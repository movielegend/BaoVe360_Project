'use strict';

module.exports = {
  version: '009',
  name: 'system_config',

  async up(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.SystemConfig','U') IS NULL
      BEGIN
        CREATE TABLE SystemConfig (
          id           INT IDENTITY(1,1) PRIMARY KEY,
          configKey    NVARCHAR(100) UNIQUE NOT NULL,
          configValue  NVARCHAR(500) NOT NULL,
          description  NVARCHAR(500) NULL,
          updatedAt    DATETIME2     DEFAULT GETDATE()
        );
        INSERT INTO SystemConfig (configKey, configValue, description) VALUES
          ('basicSalaryFixed',         '6000000.00', N'Lương cứng cơ bản'),
          ('standardWorkDays',         '26',         N'Số công chuẩn/tháng'),
          ('allowedLeaveDays',         '4',          N'Số ngày nghỉ phép được phép'),
          ('allowanceAmount',          '1200000.00', N'Phụ cấp thông thường'),
          ('nightShiftAllowanceAmount','2000000.00', N'Phụ cấp ca đêm'),
          ('attendanceBonusAmount',    '200000.00',  N'Thưởng chuyên cần'),
          ('overtimeRatePerHour',      '25000.00',   N'Đơn giá tăng ca/giờ');
      END
    `);
  },

  async down(pool, sql) {
    await pool.request().query(`
      IF OBJECT_ID('dbo.SystemConfig','U') IS NOT NULL DROP TABLE SystemConfig;
    `);
  },
};
