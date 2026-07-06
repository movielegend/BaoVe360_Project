'use strict';

module.exports = {
  version: '011',
  name: 'checkins_watermark_columns',

  async up(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.CheckIns','U') IS NOT NULL
      BEGIN
        IF COL_LENGTH('dbo.CheckIns','originalPhotoUri')  IS NULL ALTER TABLE CheckIns ADD originalPhotoUri  NVARCHAR(500)   NULL;
        IF COL_LENGTH('dbo.CheckIns','displayPhotoUri')   IS NULL ALTER TABLE CheckIns ADD displayPhotoUri   NVARCHAR(500)   NULL;
        IF COL_LENGTH('dbo.CheckIns','watermarkCreated')  IS NULL ALTER TABLE CheckIns ADD watermarkCreated  BIT             NOT NULL DEFAULT 0;
        IF COL_LENGTH('dbo.CheckIns','faceDistance')      IS NULL ALTER TABLE CheckIns ADD faceDistance      DECIMAL(10,6)   NULL;
        IF COL_LENGTH('dbo.CheckIns','faceSimilarity')    IS NULL ALTER TABLE CheckIns ADD faceSimilarity    DECIMAL(10,6)   NULL;
        IF COL_LENGTH('dbo.CheckIns','geminiResult')      IS NULL ALTER TABLE CheckIns ADD geminiResult      NVARCHAR(MAX)   NULL;
        IF COL_LENGTH('dbo.CheckIns','livenessResult')    IS NULL ALTER TABLE CheckIns ADD livenessResult    NVARCHAR(MAX)   NULL;
        IF COL_LENGTH('dbo.CheckIns','verificationScore') IS NULL ALTER TABLE CheckIns ADD verificationScore DECIMAL(5,2)    NULL;

        UPDATE CheckIns
        SET originalPhotoUri = COALESCE(originalPhotoUri, photoUri),
            watermarkCreated  = COALESCE(watermarkCreated, 0)
        WHERE originalPhotoUri IS NULL OR watermarkCreated IS NULL;
      END
    `);
  },

  async down(pool, sql) {
    // watermarkCreated has a DEFAULT constraint — must drop it before dropping the column
    await pool.request().query(`
      DECLARE @cn NVARCHAR(256) = NULL;
      SELECT @cn = dc.name FROM sys.default_constraints dc
        JOIN sys.columns c ON dc.parent_object_id=c.object_id AND dc.parent_column_id=c.column_id
        WHERE dc.parent_object_id=OBJECT_ID('dbo.CheckIns') AND c.name='watermarkCreated';
      IF @cn IS NOT NULL EXEC('ALTER TABLE CheckIns DROP CONSTRAINT [' + @cn + ']');
      IF COL_LENGTH('dbo.CheckIns','watermarkCreated') IS NOT NULL ALTER TABLE CheckIns DROP COLUMN watermarkCreated;
    `);

    const cols = [
      'originalPhotoUri', 'displayPhotoUri',
      'faceDistance', 'faceSimilarity',
      'geminiResult', 'livenessResult', 'verificationScore',
    ];
    for (const col of cols) {
      await pool.request().query(
        `IF COL_LENGTH('dbo.CheckIns','${col}') IS NOT NULL ALTER TABLE CheckIns DROP COLUMN ${col}`
      );
    }
  },
};
