-- 独立用途：条件迁移
-- 执行条件：仅对已确认需补授板块查看权的历史 PG 库，核对权限、备份并获授权后记录本次新增角色，禁止按缺行推断授权。
-- 此脚本记录 migration.sectors_view_v1，仅用于旧库专项授权，菜单由正式初始化管理。
-- 所有授权变更与 perm_ver 自增必须同一 PG 事务提交。
--
-- 影响：sys_role_resource（normal/tenant_admin 获得 sectors:view）+ 受影响用户 perm_ver 自增。
--   sectors:view：GET /api/sectors*（板块行情列表/详情，板块概念 R22/T8）
-- 守卫：require_perm('sectors:view')；无授权用户接口 403 fail-closed。
--
-- 可逆性：正向段把本次实际插入的角色写入 marker.inserted_roles；回滚只删除这些角色的
-- `sectors:view`。历史旧 marker 若没有 inserted_roles，安全回滚必须 no-op，并先从迁移前快照
-- 人工恢复；禁止猜测并删除 normal/tenant_admin 的现存合法授权。
--
-- 并发安全：正向/回滚均先取同一把事务级 advisory lock 串行化；marker 缺失/已存在时整体 no-op；
--           仅当确有增删才 bump perm_ver。

-- ========== 正向：授予 sectors:view（幂等，marker 已存在则 no-op）==========
BEGIN;

SELECT pg_advisory_xact_lock(8410010003);

DO $$
DECLARE
    v_changed integer := 0;
    v_n integer;
    v_inserted_roles text[];
BEGIN
    IF EXISTS (SELECT 1 FROM app_config WHERE key = 'migration.sectors_view_v1') THEN
        RETURN;  -- 已应用，整段 no-op
    END IF;

    -- 资源行：_SEED_RESOURCES 已加 sectors:view（id=code），此处幂等补齐既有库缺行
    INSERT INTO sys_resource (id, menu_id, code, name, type, api_method, api_path, sort, is_builtin)
    SELECT 'sectors:view', '/sectors', 'sectors:view', '查看板块行情', 'api', 'GET', '/api/sectors', 9990, TRUE
    WHERE NOT EXISTS (SELECT 1 FROM sys_resource WHERE id = 'sectors:view');

    SELECT coalesce(array_agg(ro.role_id), ARRAY[]::text[]) INTO v_inserted_roles
    FROM (VALUES ('normal'), ('tenant_admin')) AS ro(role_id)
    WHERE NOT EXISTS (
        SELECT 1 FROM sys_role_resource rr
        WHERE rr.role_id = ro.role_id AND rr.resource_id = 'sectors:view'
    );

    INSERT INTO sys_role_resource (role_id, resource_id)
    SELECT unnest(v_inserted_roles), 'sectors:view'
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    IF v_changed > 0 THEN
        UPDATE sys_user u SET perm_ver = perm_ver + 1
        WHERE EXISTS (
            SELECT 1 FROM sys_user_role ur
            WHERE ur.user_id = u.id AND ur.role_id IN ('normal', 'tenant_admin')
        );
    END IF;

    INSERT INTO app_config (key, value, updated_at)
    VALUES (
        'migration.sectors_view_v1',
        jsonb_build_object('applied', true, 'inserted_roles', to_jsonb(v_inserted_roles))::text,
        now()
    );
END $$;

COMMIT;

-- ========== 回滚：确定性恢复（marker 缺失则 no-op）==========
-- BEGIN;
--
-- SELECT pg_advisory_xact_lock(8410010003);
--
-- DO $$
-- DECLARE
--     v_changed integer := 0;
--     v_n integer;
--     v_inserted_roles text[];
-- BEGIN
--     IF NOT EXISTS (SELECT 1 FROM app_config WHERE key = 'migration.sectors_view_v1') THEN
--         RETURN;  -- 未应用，整段 no-op
--     END IF;
--
--     SELECT coalesce(array_agg(inserted.role_id), ARRAY[]::text[]) INTO v_inserted_roles
--     FROM app_config cfg
--     CROSS JOIN LATERAL jsonb_array_elements_text(
--         coalesce(cfg.value::jsonb->'inserted_roles', '[]'::jsonb)
--     ) AS inserted(role_id)
--     WHERE cfg.key = 'migration.sectors_view_v1';
--
--     IF NOT EXISTS (
--         SELECT 1 FROM app_config
--         WHERE key = 'migration.sectors_view_v1'
--           AND value::jsonb ? 'inserted_roles'
--     ) THEN
--         RAISE WARNING 'marker 缺少 inserted_roles，拒绝破坏性回滚；请使用迁移前快照';
--         RETURN;
--     END IF;
--
--     -- 只删除本回填实际新增的授权；迁移前已有授权不会进入 marker。
--     DELETE FROM sys_role_resource
--     WHERE role_id = ANY(v_inserted_roles) AND resource_id = 'sectors:view';
--     GET DIAGNOSTICS v_n = ROW_COUNT; v_changed := v_changed + v_n;
--
--     IF v_changed > 0 THEN
--         UPDATE sys_user u SET perm_ver = perm_ver + 1
--         WHERE EXISTS (
--             SELECT 1 FROM sys_user_role ur
--             WHERE ur.user_id = u.id AND ur.role_id IN ('normal', 'tenant_admin')
--         );
--     END IF;
--
--     -- tombstone：留 marker 但标记已回滚，使正向迁移重启后 no-op、权限不被自动复活
--     UPDATE app_config SET value = '{"applied":false,"rolled_back":true}', updated_at = now()
--     WHERE key = 'migration.sectors_view_v1';
-- END $$;
--
-- COMMIT;
--
-- 重新启用（须显式操作）：删除 tombstone 后再跑正向段。
--   DELETE FROM app_config WHERE key = 'migration.sectors_view_v1';
