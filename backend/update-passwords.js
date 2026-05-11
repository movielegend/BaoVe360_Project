
const sql = require('mssql');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || '123456',
  server: process.env.DB_SERVER || 'DESKTOP-1113Q27',
  database: process.env.DB_NAME || 'BaoVe360',
  options: {
    encrypt: true,
    trustServerCertificate: true,
  },
};

async function updatePasswords() {
  try {
    console.log('Đang kết nối SQL Server...');
    await sql.connect(dbConfig);
    console.log('✅ Kết nối thành công!');

    // Tạo hash mới cho mật khẩu "admin123"
    const adminHash = await bcrypt.hash('admin123', 10);
    // Tạo hash mới cho mật khẩu "123456"
    const employeeHash = await bcrypt.hash('123456', 10);

    console.log('\nHash mới cho admin123:', adminHash);
    console.log('Hash mới cho 123456:', employeeHash);

    // Cập nhật mật khẩu admin
    await sql.query(`
      UPDATE Users 
      SET passwordHash = '${adminHash}' 
      WHERE phone = '0909888888'
    `);
    console.log('\n✅ Cập nhật mật khẩu Admin thành công!');

    // Cập nhật mật khẩu các nhân viên
    await sql.query(`
      UPDATE Users 
      SET passwordHash = '${employeeHash}' 
      WHERE phone IN ('0909123456', '0909234567', '0909345678')
    `);
    console.log('✅ Cập nhật mật khẩu Nhân viên thành công!');

    console.log('\n🎉 Hoàn thành! Bạn có thể đăng nhập với:');
    console.log('  Admin: 0909888888 / admin123');
    console.log('  NV An: 0909123456 / 123456');
    console.log('  NV Bình: 0909234567 / 123456');
    console.log('  NV Cẩm: 0909345678 / 123456');

    await sql.close();
  } catch (err) {
    console.error('❌ Lỗi:', err);
  }
}

updatePasswords();

