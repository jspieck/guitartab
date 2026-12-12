import mysql2 from 'mysql2'
import {
  DataTypes,
  Model,
  Sequelize,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from 'sequelize'
import type { ServerConfig } from './config'

/**
 * The database: MySQL on the host, SQLite in tests and for a quick local start. The schema
 * comes only from `migrations/` (`migrator.ts`); the models below describe the tables for
 * queries and never create or change them (no `sequelize.sync()`).
 */

export class ErrorReport extends Model<InferAttributes<ErrorReport>, InferCreationAttributes<ErrorReport>> {
  declare id: CreationOptional<number>
  declare message: string
  declare stack: string
  declare source: string
  declare appVersion: string
  declare layout: string
  declare userAgent: string
  /** Same message and first stack line → same fingerprint; the admin view groups by it. */
  declare fingerprint: string
  declare createdAt: CreationOptional<Date>
}

export class Feedback extends Model<InferAttributes<Feedback>, InferCreationAttributes<Feedback>> {
  declare id: CreationOptional<number>
  declare message: string
  declare contact: string
  declare mood: string
  declare appVersion: string
  declare createdAt: CreationOptional<Date>
}

export interface Database {
  sequelize: Sequelize
  ErrorReport: typeof ErrorReport
  Feedback: typeof Feedback
}

function connect(config: ServerConfig): Sequelize {
  const { db } = config
  if (db.dialect === 'sqlite') {
    return new Sequelize({ dialect: 'sqlite', storage: db.storage, logging: false })
  }
  return new Sequelize(db.name, db.user, db.password, {
    dialect: 'mysql',
    // Passed in, so the esbuild bundle contains it (Sequelize would require() it by name).
    dialectModule: mysql2,
    host: db.host,
    port: db.port,
    logging: false,
    pool: { max: 5, min: 0, idle: 10_000 },
    dialectOptions: { connectTimeout: 10_000 },
  })
}

/** Each database gets its own model classes, so tests can open several at once. */
export function openDatabase(config: ServerConfig): Database {
  const sequelize = connect(config)
  class ErrorReportModel extends ErrorReport {}
  class FeedbackModel extends Feedback {}
  ErrorReportModel.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      message: { type: DataTypes.STRING(1000), allowNull: false },
      stack: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
      source: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'other' },
      appVersion: { type: DataTypes.STRING(64), allowNull: false },
      layout: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
      userAgent: { type: DataTypes.STRING(300), allowNull: false, defaultValue: '' },
      fingerprint: { type: DataTypes.STRING(40), allowNull: false },
      createdAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'error_reports', updatedAt: false },
  )
  FeedbackModel.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      message: { type: DataTypes.TEXT, allowNull: false },
      contact: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
      mood: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
      appVersion: { type: DataTypes.STRING(64), allowNull: false },
      createdAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'feedback', updatedAt: false },
  )
  return { sequelize, ErrorReport: ErrorReportModel, Feedback: FeedbackModel }
}
