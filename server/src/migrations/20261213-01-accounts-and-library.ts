import { DataTypes, type QueryInterface } from 'sequelize'

/**
 * Big win 48: accounts (users, login sessions, one-time e-mail tokens) and the song library
 * (songs with their versions). Secrets are never stored: sessions and e-mail tokens are kept
 * as SHA-256 of the random value, passwords as scrypt hashes.
 */

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable('users', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(200), allowNull: true },
    displayName: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
    emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
    lastLoginAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  })

  await queryInterface.createTable('user_sessions', {
    // SHA-256 (hex) of the cookie's value.
    id: { type: DataTypes.STRING(64), primaryKey: true },
    // A random id the account page shows and signs out by (the hash stays secret).
    publicId: { type: DataTypes.STRING(36), allowNull: false, unique: true },
    userId: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    browser: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
    os: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
    device: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
    lastSeenAt: { type: DataTypes.DATE, allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('user_sessions', ['userId'])
  await queryInterface.addIndex('user_sessions', ['expiresAt'])

  await queryInterface.createTable('email_tokens', {
    // SHA-256 (hex) of the token in the link.
    id: { type: DataTypes.STRING(64), primaryKey: true },
    email: { type: DataTypes.STRING(254), allowNull: false },
    purpose: { type: DataTypes.STRING(16), allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    usedAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('email_tokens', ['email'])
  await queryInterface.addIndex('email_tokens', ['expiresAt'])

  await queryInterface.createTable('library_songs', {
    id: { type: DataTypes.STRING(36), primaryKey: true },
    userId: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    title: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
    artist: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
    trackCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    folder: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
    tags: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '[]' },
    revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    sizeBytes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    deletedAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('library_songs', ['userId', 'updatedAt'])

  await queryInterface.createTable('library_revisions', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    songId: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'library_songs', key: 'id' },
      onDelete: 'CASCADE',
    },
    revision: { type: DataTypes.INTEGER, allowNull: false },
    // The .gt file as uploaded (LZ-compressed); MySQL LONGBLOB.
    data: { type: DataTypes.BLOB('long'), allowNull: false },
    sizeBytes: { type: DataTypes.INTEGER, allowNull: false },
    device: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('library_revisions', ['songId', 'revision'], { unique: true })
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable('library_revisions')
  await queryInterface.dropTable('library_songs')
  await queryInterface.dropTable('email_tokens')
  await queryInterface.dropTable('user_sessions')
  await queryInterface.dropTable('users')
}
