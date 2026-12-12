import { DataTypes, type QueryInterface } from 'sequelize'

/** Big win 47: error reports (kept 30 days) and feedback messages. */

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable('error_reports', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    message: { type: DataTypes.STRING(1000), allowNull: false },
    stack: { type: DataTypes.TEXT, allowNull: false },
    source: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'other' },
    appVersion: { type: DataTypes.STRING(64), allowNull: false },
    layout: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
    userAgent: { type: DataTypes.STRING(300), allowNull: false, defaultValue: '' },
    fingerprint: { type: DataTypes.STRING(40), allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  })
  // Pruning and the daily cap query by date; the admin view groups by fingerprint.
  await queryInterface.addIndex('error_reports', ['createdAt'])
  await queryInterface.addIndex('error_reports', ['fingerprint'])

  await queryInterface.createTable('feedback', {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    message: { type: DataTypes.TEXT, allowNull: false },
    contact: { type: DataTypes.STRING(200), allowNull: false, defaultValue: '' },
    mood: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '' },
    appVersion: { type: DataTypes.STRING(64), allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  })
  await queryInterface.addIndex('feedback', ['createdAt'])
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable('feedback')
  await queryInterface.dropTable('error_reports')
}
