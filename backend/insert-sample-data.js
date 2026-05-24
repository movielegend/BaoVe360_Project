const sql = require('mssql');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });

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

async function main() {
  try {
    console.log('🔄 Đang kết nối đến database...');
    const pool = await sql.connect(dbConfig);
    console.log('✅ Kết nối thành công!');

    const sqlFile = path.join(__dirname, 'sql', 'sample-data-demo.sql');
    console.log('📄 Đang đọc file SQL:', sqlFile);
    
    let sqlContent = fs.readFileSync(sqlFile, 'utf8');
    
    // Split into batches separated by GO (case insensitive)
    const batches = sqlContent.split(/\bGO\b/i);
    
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i].trim();
      if (!batch || batch.length === 0) continue;
      
      console.log(`📤 Đang thực thi batch ${i + 1}/${batches.length}...`);
      try {
        await pool.request().batch(batch);
      } catch (err) {
        // Ignore errors that are just "PRINT" statements or minor issues
        console.warn('⚠️ Cảnh báo khi thực thi batch:', err.message);
      }
    }

    console.log('✅ Hoàn thành! Dữ liệu mẫu đã được thêm vào database!');
    console.log('');
    console.log('--- THÔNG TIN ĐĂNG NHẬP ---');
    console.log('Admin: phone=0909888888, password=admin123');
    console.log('NV1 (cham cong duoc): phone=0909123456, password=123456');
    console.log('NV2 (khong cham cong duoc - ngoai vung): phone=0909234567, password=123456');
    console.log('NV3 (Doi truong): phone=0909345678, password=123456');
    
    await pool.close();
  } catch (err) {
    console.error('❌ Lỗi:', err);
    process.exit(1);
  }
}

main();
