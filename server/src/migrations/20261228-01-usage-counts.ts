import { DataTypes, type QueryInterface } from 'sequelize'

/** Big win 36: how often the app was started and each feature used, one row per day and name. */

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.createTable('usage_counts', {
    // YYYY-MM-DD (UTC); a day is the finest detail stored
    day: { type: DataTypes.STRING(10), primaryKey: true },
    name: { type: DataTypes.STRING(32), primaryKey: true },
    count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  })
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable('usage_counts')
}
