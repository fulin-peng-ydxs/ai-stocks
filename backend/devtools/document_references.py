"""检查开发过程资料的归属、独立 SQL 的用途及现行引用。"""

from __future__ import annotations

import posixpath
import re
from pathlib import Path
from urllib.parse import unquote

from backend.devtools.ci_changes import git

PROCESS = "agent-works/development-process/"
PROCESS_STEMS = {"requirement", "requirement-closure", "plan", "development-trace"}
ARCHIVE = re.compile(r"^归档状态[：:]\s*已归档\s*$", re.MULTILINE)
SOURCE_TYPES = {
    ".md", ".ts", ".tsx", ".vue", ".js", ".mjs", ".css", ".py", ".sh", ".sql",
    ".yml", ".yaml", ".html", ".json", ".toml",
}
REFERENCE = re.compile(r"(?<![\w./-])([\w./-]+\.md)(?![\w-]|\.\w)", re.IGNORECASE)
DESIGN_SECTION = re.compile(r"DESIGN(?:\.md)?(?:\s+[\w-]+，)?\s*§(\d+(?:\.\d+)*)")
OLD_SECTION = re.compile(r"(?:SDD|plan|requirement|规范|计划|需求)\s*§\d")
SQL_HEADER = re.compile(
    r"^-- 独立用途：(条件迁移|定向修复|只读核验|专项回滚)\n-- 执行条件：[ \t]*\S"
)
SQL_LINK = re.compile(r"\]\((?!https?://)([^()\s#]+\.sql)(?:#[^)]*)?\)", re.IGNORECASE)
SQL_WRITE = re.compile(r"\b(?:insert|update|delete|merge|truncate|alter|create|drop|copy)\b", re.IGNORECASE)


def sql_violation(name: str, path: Path) -> str | None:
    if name.startswith("backend/tests/fixtures/database/"):
        return None
    if not name.startswith(PROCESS) or "/" not in name[len(PROCESS):]:
        return f"{name} 专项 SQL 应放入 {PROCESS} 下对应模块"
    text = path.read_text(encoding="utf8")
    header = SQL_HEADER.match(text)
    if not header:
        return f"{name} 缺少有效的独立用途或执行条件，常规结构与 seed 只维护正式初始化入口"
    if header[1] == "只读核验":
        # 仅提示明显冲突，不能替代执行时的只读连接和目标核对。
        statements = re.sub(r"--[^\n]*|/\*.*?\*/|'(?:''|[^'])*'", " ", text, flags=re.DOTALL)
        if SQL_WRITE.search(statements):
            return f"{name} 只读核验中存在写入关键字"
    return None


def violations(root: Path, paths: list[str]) -> list[str]:
    files = {
        name: root / name for name in paths
        if Path(name).suffix.lower() in SOURCE_TYPES
        and not (root / name).is_symlink() and (root / name).is_file()
    }
    docs = {name for name in files if name.lower().endswith(".md")}
    archived = {name for name in docs if ARCHIVE.search(files[name].read_text(encoding="utf8"))}
    design = files["DESIGN.md"].read_text(encoding="utf8") if "DESIGN.md" in files else ""
    sections = set(re.findall(r"^#+ (\d+(?:\.\d+)*)\.? ", design, re.MULTILINE))
    process_docs = {name for name in docs if name.startswith(PROCESS)}
    old_paths = {name.replace(PROCESS, "agent-works/", 1) for name in process_docs}
    old_names = {Path(name).name for name in archived | process_docs}
    errors = []
    for name in sorted(docs - process_docs):
        if name.startswith("agent-works/") and (name in archived or Path(name).stem in PROCESS_STEMS):
            errors.append(f"{name} 开发过程资料应放入 {PROCESS}")
    for name, path in files.items():
        if path.suffix.lower() == ".sql" and (error := sql_violation(name, path)):
            errors.append(error)
        if name in archived or name.startswith(PROCESS):
            continue
        text = path.read_text(encoding="utf8")
        if ".md" not in text.lower() and "§" not in text and name not in docs:
            continue
        for number, line in enumerate(text.splitlines(), 1):
            if name in docs:
                for ref in SQL_LINK.findall(line):
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(name), unquote(ref)))
                    if target.lstrip("/") not in files:
                        errors.append(f"{name}:{number} SQL 链接失效 {ref}")
            for section in DESIGN_SECTION.findall(line):
                if section not in sections:
                    errors.append(f"{name}:{number} DESIGN 缺少章节 §{section}")
            if OLD_SECTION.search(line):
                errors.append(f"{name}:{number} 旧章节引用，请指向现行文档或说明具体规则")
            if ".md" not in line.lower():
                continue
            local = re.sub(r"https?://[^\s)>\"']+", "", line)
            for match in REFERENCE.finditer(unquote(local)):
                ref = match[1]
                near = posixpath.normpath(posixpath.join(posixpath.dirname(name), ref))
                target = near if near in docs else posixpath.normpath(ref.lstrip("/"))
                # 迁移前的旧路径也应报错，即使原位置已经没有文件。
                if target.startswith(PROCESS) or (
                    target not in docs and (target in old_paths or near in old_paths or near.startswith(PROCESS))
                ):
                    errors.append(f"{name}:{number} 现行入口引用开发过程文档 {ref}")
                elif target in archived or (target not in docs and "/" not in ref and ref in old_names):
                    errors.append(f"{name}:{number} 引用了归档文档 {ref}")
    return errors


def check_references(root: Path) -> None:
    names = git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split("\0")
    errors = violations(root, names)
    if errors:
        raise ValueError("\n".join(errors))
