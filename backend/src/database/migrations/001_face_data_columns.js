'use strict';

module.exports = {
  version: '001',
  name: 'face_data_columns',

  async up(pool, sql) {
    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('FaceData') AND name = 'embeddingLabel'
      )
        ALTER TABLE FaceData ADD embeddingLabel NVARCHAR(20) NULL;
    `);

    await pool.request().query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('PendingRegistrations') AND name = 'facePhotoFront'
      )
      BEGIN
        ALTER TABLE PendingRegistrations ADD
          facePhotoFront NVARCHAR(500) NULL,
          facePhotoLeft  NVARCHAR(500) NULL,
          facePhotoRight NVARCHAR(500) NULL;
      END
    `);
  },

  async down(pool, sql) {
    const stmts = [
      `IF COL_LENGTH('dbo.FaceData','embeddingLabel') IS NOT NULL ALTER TABLE FaceData DROP COLUMN embeddingLabel`,
      `IF COL_LENGTH('dbo.PendingRegistrations','facePhotoFront') IS NOT NULL ALTER TABLE PendingRegistrations DROP COLUMN facePhotoFront`,
      `IF COL_LENGTH('dbo.PendingRegistrations','facePhotoLeft')  IS NOT NULL ALTER TABLE PendingRegistrations DROP COLUMN facePhotoLeft`,
      `IF COL_LENGTH('dbo.PendingRegistrations','facePhotoRight') IS NOT NULL ALTER TABLE PendingRegistrations DROP COLUMN facePhotoRight`,
    ];
    for (const s of stmts) await pool.request().query(s);
  },
};
