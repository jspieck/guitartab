import { DataTypes, type QueryInterface } from 'sequelize'

/**
 * Big win 49: short share links (`/s/<id>`) to library songs, their preview images, and reports
 * from viewers that the site owner reviews (take a link down or dismiss the report).
 */

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable('shares', {
    // 16 characters of base64url, 96 random bits: the link itself.
    id: { type: DataTypes.STRING(16), primaryKey: true },
    userId: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    songId: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: 'library_songs', key: 'id' },
      onDelete: 'CASCADE',
    },
    bar: { type: DataTypes.INTEGER, allowNull: true },
    loopStart: { type: DataTypes.INTEGER, allowNull: true },
    loopEnd: { type: DataTypes.INTEGER, allowNull: true },
    speed: { type: DataTypes.INTEGER, allowNull: true },
    expiresAt: { type: DataTypes.DATE, allowNull: true },
    takenDownAt: { type: DataTypes.DATE, allowNull: true },
    takedownReason: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
    views: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    // PNG or JPEG drawn by the owner's editor (the server can't draw a tab); MySQL MEDIUMBLOB.
    previewData: { type: DataTypes.BLOB('medium'), allowNull: true },
    previewType: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
    previewRevision: { type: DataTypes.INTEGER, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('shares', ['userId'])
  await queryInterface.addIndex('shares', ['songId'])

  await queryInterface.createTable('share_reports', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    shareId: {
      type: DataTypes.STRING(16),
      allowNull: false,
      references: { model: 'shares', key: 'id' },
      onDelete: 'CASCADE',
    },
    reason: { type: DataTypes.STRING(16), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    contact: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
    resolvedAt: { type: DataTypes.DATE, allowNull: true },
    // 'taken-down' | 'dismissed' | 'restored'
    resolution: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('share_reports', ['shareId'])
  await queryInterface.addIndex('share_reports', ['resolvedAt'])
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable('share_reports')
  await queryInterface.dropTable('shares')
}
