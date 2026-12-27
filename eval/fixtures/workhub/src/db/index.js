const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

const conn = new DatabaseSync(config.databaseFile);
conn.exec('PRAGMA foreign_keys = ON');

const db = {
  async get(sql, ...args) { return conn.prepare(sql).get(...args); },
  async all(sql, ...args) { return conn.prepare(sql).all(...args); },
  async run(sql, ...args) {
    const r = conn.prepare(sql).run(...args);
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  },
  exec(sql) { conn.exec(sql); },
};

module.exports = db;
