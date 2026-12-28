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

/** Big win 36: how often something happened on a day (`usage.ts`); nothing about who. */
export class UsageCount extends Model<InferAttributes<UsageCount>, InferCreationAttributes<UsageCount>> {
  declare day: string
  declare name: string
  declare count: number
}

export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: string
  declare email: string
  declare passwordHash: string | null
  declare displayName: CreationOptional<string>
  declare emailVerifiedAt: Date | null
  declare lastLoginAt: Date | null
  declare createdAt: CreationOptional<Date>
  declare updatedAt: CreationOptional<Date>
}

export class UserSession extends Model<InferAttributes<UserSession>, InferCreationAttributes<UserSession>> {
  /** SHA-256 of the cookie value. */
  declare id: string
  declare publicId: string
  declare userId: string
  declare browser: string
  declare os: string
  declare device: string
  declare lastSeenAt: Date
  declare expiresAt: Date
  declare createdAt: CreationOptional<Date>
}

export type EmailTokenPurpose = 'login' | 'reset'

export class EmailToken extends Model<InferAttributes<EmailToken>, InferCreationAttributes<EmailToken>> {
  /** SHA-256 of the token in the link. */
  declare id: string
  declare email: string
  declare purpose: EmailTokenPurpose
  declare expiresAt: Date
  declare usedAt: Date | null
  declare createdAt: CreationOptional<Date>
}

export class LibrarySong extends Model<InferAttributes<LibrarySong>, InferCreationAttributes<LibrarySong>> {
  declare id: string
  declare userId: string
  declare title: string
  declare artist: string
  declare trackCount: number
  declare folder: string
  /** JSON array of strings. */
  declare tags: string
  declare revision: number
  declare sizeBytes: number
  declare deletedAt: Date | null
  declare createdAt: CreationOptional<Date>
  declare updatedAt: CreationOptional<Date>
}

export class LibraryRevision extends Model<
  InferAttributes<LibraryRevision>,
  InferCreationAttributes<LibraryRevision>
> {
  declare id: CreationOptional<number>
  declare songId: string
  declare revision: number
  declare data: Buffer
  declare sizeBytes: number
  declare device: string
  declare createdAt: CreationOptional<Date>
}

export class Share extends Model<InferAttributes<Share>, InferCreationAttributes<Share>> {
  declare id: string
  declare userId: string
  declare songId: string
  declare bar: number | null
  declare loopStart: number | null
  declare loopEnd: number | null
  declare speed: number | null
  declare expiresAt: Date | null
  declare takenDownAt: CreationOptional<Date | null>
  declare takedownReason: CreationOptional<string>
  declare views: CreationOptional<number>
  declare previewData: CreationOptional<Buffer | null>
  declare previewType: CreationOptional<string>
  declare previewRevision: CreationOptional<number | null>
  declare createdAt: CreationOptional<Date>
  declare updatedAt: CreationOptional<Date>
}

export class ShareReport extends Model<InferAttributes<ShareReport>, InferCreationAttributes<ShareReport>> {
  declare id: CreationOptional<number>
  declare shareId: string
  declare reason: string
  declare message: string
  declare contact: string
  declare resolvedAt: CreationOptional<Date | null>
  declare resolution: CreationOptional<string>
  declare createdAt: CreationOptional<Date>
}

export interface Database {
  sequelize: Sequelize
  ErrorReport: typeof ErrorReport
  Feedback: typeof Feedback
  UsageCount: typeof UsageCount
  User: typeof User
  UserSession: typeof UserSession
  EmailToken: typeof EmailToken
  LibrarySong: typeof LibrarySong
  LibraryRevision: typeof LibraryRevision
  Share: typeof Share
  ShareReport: typeof ShareReport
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
  return {
    sequelize,
    ErrorReport: ErrorReportModel,
    Feedback: FeedbackModel,
    UsageCount: initUsageModel(sequelize),
    ...initAccountModels(sequelize),
  }
}

/** Big win 36: daily totals (table from 20261228-01-usage-counts). */
function initUsageModel(sequelize: Sequelize) {
  class UsageCountModel extends UsageCount {}
  UsageCountModel.init(
    {
      day: { type: DataTypes.STRING(10), primaryKey: true },
      name: { type: DataTypes.STRING(32), primaryKey: true },
      count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { sequelize, tableName: 'usage_counts', timestamps: false },
  )
  return UsageCountModel
}

/** Big win 48: accounts and the song library (tables from 20261213-01-accounts-and-library). */
function initAccountModels(sequelize: Sequelize) {
  return { ...initUserModels(sequelize), ...initLibraryModels(sequelize), ...initShareModels(sequelize) }
}

function initUserModels(sequelize: Sequelize) {
  class UserModel extends User {}
  class UserSessionModel extends UserSession {}
  class EmailTokenModel extends EmailToken {}
  UserModel.init(
    {
      id: { type: DataTypes.STRING(36), primaryKey: true },
      email: { type: DataTypes.STRING(254), allowNull: false },
      passwordHash: { type: DataTypes.STRING(200), allowNull: true },
      displayName: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
      emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
      lastLoginAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'users' },
  )
  UserSessionModel.init(
    {
      id: { type: DataTypes.STRING(64), primaryKey: true },
      publicId: { type: DataTypes.STRING(36), allowNull: false },
      userId: { type: DataTypes.STRING(36), allowNull: false },
      browser: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
      os: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
      device: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
      lastSeenAt: { type: DataTypes.DATE, allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      createdAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'user_sessions', updatedAt: false },
  )
  EmailTokenModel.init(
    {
      id: { type: DataTypes.STRING(64), primaryKey: true },
      email: { type: DataTypes.STRING(254), allowNull: false },
      purpose: { type: DataTypes.STRING(16), allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'email_tokens', updatedAt: false },
  )
  return { User: UserModel, UserSession: UserSessionModel, EmailToken: EmailTokenModel }
}

function initLibraryModels(sequelize: Sequelize) {
  class LibrarySongModel extends LibrarySong {}
  class LibraryRevisionModel extends LibraryRevision {}
  LibrarySongModel.init(
    {
      id: { type: DataTypes.STRING(36), primaryKey: true },
      userId: { type: DataTypes.STRING(36), allowNull: false },
      title: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
      artist: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
      trackCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      folder: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
      tags: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '[]' },
      revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      sizeBytes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      deletedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'library_songs' },
  )
  LibraryRevisionModel.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      songId: { type: DataTypes.STRING(36), allowNull: false },
      revision: { type: DataTypes.INTEGER, allowNull: false },
      data: { type: DataTypes.BLOB('long'), allowNull: false },
      sizeBytes: { type: DataTypes.INTEGER, allowNull: false },
      device: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
      createdAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'library_revisions', updatedAt: false },
  )
  return { LibrarySong: LibrarySongModel, LibraryRevision: LibraryRevisionModel }
}

/** Big win 49: share links and reports (tables from 20261213-02-shares). */
function initShareModels(sequelize: Sequelize) {
  class ShareModel extends Share {}
  class ShareReportModel extends ShareReport {}
  ShareModel.init(
    {
      id: { type: DataTypes.STRING(16), primaryKey: true },
      userId: { type: DataTypes.STRING(36), allowNull: false },
      songId: { type: DataTypes.STRING(36), allowNull: false },
      bar: { type: DataTypes.INTEGER, allowNull: true },
      loopStart: { type: DataTypes.INTEGER, allowNull: true },
      loopEnd: { type: DataTypes.INTEGER, allowNull: true },
      speed: { type: DataTypes.INTEGER, allowNull: true },
      expiresAt: { type: DataTypes.DATE, allowNull: true },
      takenDownAt: { type: DataTypes.DATE, allowNull: true },
      takedownReason: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
      views: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      previewData: { type: DataTypes.BLOB('medium'), allowNull: true },
      previewType: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
      previewRevision: { type: DataTypes.INTEGER, allowNull: true },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'shares' },
  )
  ShareReportModel.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      shareId: { type: DataTypes.STRING(16), allowNull: false },
      reason: { type: DataTypes.STRING(16), allowNull: false },
      message: { type: DataTypes.TEXT, allowNull: false },
      contact: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
      resolvedAt: { type: DataTypes.DATE, allowNull: true },
      resolution: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
      createdAt: DataTypes.DATE,
    },
    { sequelize, tableName: 'share_reports', updatedAt: false },
  )
  return { Share: ShareModel, ShareReport: ShareReportModel }
}
