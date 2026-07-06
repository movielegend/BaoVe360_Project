'use strict';

module.exports = {
  version: '007',
  name: 'shift_templates',

  async up(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.ShiftTemplates','U') IS NULL
      BEGIN
        CREATE TABLE ShiftTemplates (
          id           INT IDENTITY(1,1) PRIMARY KEY,
          name         NVARCHAR(100) NOT NULL,
          startTime    TIME          NOT NULL,
          endTime      TIME          NOT NULL,
          isNightShift BIT           DEFAULT 0,
          isActive     BIT           DEFAULT 1,
          createdAt    DATETIME2     DEFAULT GETDATE()
        );
        INSERT INTO ShiftTemplates (name, startTime, endTime, isNightShift) VALUES
          (N'Ca sáng',  '06:00:00', '14:00:00', 0),
          (N'Ca chiều', '14:00:00', '22:00:00', 0),
          (N'Ca đêm',   '22:00:00', '06:00:00', 1);
      END
      ELSE
      BEGIN
        -- Ensure canonical shift data
        MERGE INTO ShiftTemplates AS target
        USING (VALUES
          (1, N'Ca sáng',  '06:00:00', '14:00:00', 0),
          (2, N'Ca chiều', '14:00:00', '22:00:00', 0),
          (3, N'Ca đêm',   '22:00:00', '06:00:00', 1)
        ) AS source (id, name, startTime, endTime, isNightShift)
        ON target.id = source.id
        WHEN MATCHED THEN
          UPDATE SET name=source.name, startTime=source.startTime,
                     endTime=source.endTime, isNightShift=source.isNightShift
        WHEN NOT MATCHED THEN
          INSERT (name, startTime, endTime, isNightShift)
          VALUES (source.name, source.startTime, source.endTime, source.isNightShift);
      END
    `);
  },

  async down(pool, sql) {
    // EmployeeShiftAssignments (added in 010) must be rolled back before this.
    // The rollback runner guarantees reverse order, so ShiftTemplates is safe to drop here.
    await pool.request().query(`
      IF OBJECT_ID('dbo.ShiftTemplates','U') IS NOT NULL DROP TABLE ShiftTemplates;
    `);
  },
};
