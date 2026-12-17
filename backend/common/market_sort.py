"""行情列表在内存分页前采用与 SQL 相同的空值和代码次序。"""

from operator import itemgetter

import pandas as pd


def sort_market_rows(
    rows: list[dict], field: str, *, descending: bool, code_field: str
) -> list[dict]:
    """等价于 ORDER BY field ASC/DESC NULLS LAST, code ASC。"""
    present, missing = [], []
    # 先固定同值时的顺序，主字段反向排序也不会翻转代码或把空值移到前面。
    for row in sorted(rows, key=itemgetter(code_field)):
        (missing if pd.isna(row.get(field)) else present).append(row)
    present.sort(key=itemgetter(field), reverse=descending)
    return present + missing
