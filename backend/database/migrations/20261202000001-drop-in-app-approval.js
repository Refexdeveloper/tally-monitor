'use strict';

const crypto = require('crypto');
const rbac = require('../../src/domain/rbac.json');

/**
 * Kissflow is the only approval. Jobs that were waiting here move on, missing
 * ledgers are released to the Bridge Agent, and roles collapse to Admin and User.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const now = new Date();
    await queryInterface.sequelize.transaction(async (transaction) => {
      const q = (sql, replacements) => queryInterface.sequelize.query(sql, { replacements, transaction });

      await q(`UPDATE processing_jobs SET status = 'READY_TO_POST' WHERE status = 'AWAITING_APPROVAL'`);
      await q(`UPDATE expense_transactions SET processing_status = 'READY_TO_POST' WHERE processing_status = 'AWAITING_APPROVAL'`);
      await q(`UPDATE voucher_configurations SET approval_policy = 'NEVER', approval_threshold = NULL WHERE approval_policy <> 'NEVER' OR approval_threshold IS NOT NULL`);
      await q(`UPDATE master_creation_requests SET status = 'APPROVED', reviewed_at = COALESCE(reviewed_at, UTC_TIMESTAMP(3)) WHERE status = 'PENDING_REVIEW'`);

      for (const p of rbac.permissions) {
        await q(
          `INSERT INTO permissions (code, module, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE module = VALUES(module), description = VALUES(description), updated_at = VALUES(updated_at)`,
          [p.code, p.module, p.description, now, now],
        );
      }
      for (const r of rbac.roles) {
        await q(
          `INSERT INTO roles (uuid, code, name, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)
           ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), is_system = 1, updated_at = VALUES(updated_at)`,
          [crypto.randomUUID(), r.code, r.name, r.description, now, now],
        );
      }

      const [permRows] = await q('SELECT id, code FROM permissions');
      const [roleRows] = await q('SELECT id, code FROM roles');
      const permId = new Map(permRows.map((p) => [p.code, p.id]));
      const roleId = new Map(roleRows.map((r) => [r.code, r.id]));

      await q(`DELETE rp FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.code IN ('ADMIN', 'USER')`);
      for (const r of rbac.roles) {
        const codes = r.permissions.includes('*') ? [...permId.keys()] : r.permissions;
        for (const code of codes) {
          if (!permId.has(code)) throw new Error(`Role ${r.code} references unknown permission ${code}`);
          await q('INSERT INTO role_permissions (role_id, permission_id, created_at) VALUES (?, ?, ?)', [roleId.get(r.code), permId.get(code), now]);
        }
      }

      await q(
        `INSERT IGNORE INTO user_roles (user_id, role_id, created_at)
         SELECT DISTINCT ur.user_id, ?, ?
         FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE r.code IN ('SUPER_ADMIN', 'ADMIN')`,
        [roleId.get('ADMIN'), now],
      );
      await q(
        `INSERT IGNORE INTO user_roles (user_id, role_id, created_at)
         SELECT DISTINCT ur.user_id, ?, ?
         FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE r.code NOT IN ('ADMIN', 'SUPER_ADMIN')
           AND NOT EXISTS (
             SELECT 1 FROM user_roles kept JOIN roles kr ON kr.id = kept.role_id
             WHERE kept.user_id = ur.user_id AND kr.code IN ('ADMIN', 'SUPER_ADMIN')
           )`,
        [roleId.get('USER'), now],
      );

      await q(`DELETE ur FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code NOT IN ('ADMIN', 'USER')`);
      await q(`DELETE rp FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.code NOT IN ('ADMIN', 'USER')`);
      await q(`DELETE FROM roles WHERE code NOT IN ('ADMIN', 'USER')`);
      await q(`DELETE FROM permissions WHERE code NOT IN (${rbac.permissions.map(() => '?').join(', ')})`, rbac.permissions.map((p) => p.code));
    });
  },

  async down() {
    throw new Error('In-app approval and the previous roles are not restored by this migration.');
  },
};
