/** MySQL 查询辅助（测试数据准备与结果校验） */
const mysql = require('mysql2/promise');

let pool;
async function getPool() {
  if (!pool) {
    pool = await mysql.createPool({
      host: process.env.E2E_DB_HOST || '127.0.0.1',
      port: Number(process.env.E2E_DB_PORT || 3306),
      user: 'oa',
      password: 'oa-password',
      database: 'oa',
      connectionLimit: 5,
    });
  }
  return pool;
}
async function query(sql, params = []) {
  const p = await getPool();
  const [rows] = await p.query(sql, params);
  return rows;
}
async function close() {
  if (pool) await pool.end();
}
module.exports = { query, close };
