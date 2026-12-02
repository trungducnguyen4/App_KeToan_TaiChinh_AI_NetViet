const fs = require('fs');

// 1. Update sales-invoice-screen.tsx
const salesPath = 'apps/web/screens/sales-invoice-screen.tsx';
let salesCode = fs.readFileSync(salesPath, 'utf8');

// Replace definitions
salesCode = salesCode.replace(
  'CRUDE_OIL: { name: "Dầu dừa thô",',
  'CRUDE_OIL: { name: "Dầu thô",'
);
salesCode = salesCode.replace(
  'FILTERED_OIL: { name: "Dầu dừa lọc",',
  'FILTERED_OIL: { name: "Dầu lọc",'
);
salesCode = salesCode.replace(
  'BYPRODUCT: { name: "Cám dừa thành phẩm",',
  'BYPRODUCT: { name: "Cám thành phẩm",'
);
salesCode = salesCode.replace(
  'MEAL_BROWN: { name: "Cám dừa nâu",',
  'MEAL_BROWN: { name: "Cám nâu",'
);
salesCode = salesCode.replace(
  'MEAL_WHITE: { name: "Cám dừa trắng",',
  'MEAL_WHITE: { name: "Cám trắng",'
);
salesCode = salesCode.replace(
  'MEAL_WHOLE: { name: "Cám dừa nguyên",',
  'MEAL_WHOLE: { name: "Cám nguyên",'
);

// Replace Box 2 slices
salesCode = salesCode.replace(
  '{ name: "Dầu dừa thô", amount: crudeOilAmount, quantity: crudeOilQty, unit: "kg", color: "#d97706", filterValue: "CRUDE_OIL" }',
  '{ name: "Dầu thô", amount: crudeOilAmount, quantity: crudeOilQty, unit: "kg", color: "#d97706", filterValue: "CRUDE_OIL" }'
);
salesCode = salesCode.replace(
  '{ name: "Dầu dừa lọc", amount: filteredOilAmount, quantity: filteredOilQty, unit: "kg", color: "#059669", filterValue: "FILTERED_OIL" }',
  '{ name: "Dầu lọc", amount: filteredOilAmount, quantity: filteredOilQty, unit: "kg", color: "#059669", filterValue: "FILTERED_OIL" }'
);

// Replace filter dropdown
salesCode = salesCode.replace(
  '<option value="CRUDE_OIL">-- Dầu dừa thô</option>',
  '<option value="CRUDE_OIL">-- Dầu thô</option>'
);
salesCode = salesCode.replace(
  '<option value="FILTERED_OIL">-- Dầu dừa lọc</option>',
  '<option value="FILTERED_OIL">-- Dầu lọc</option>'
);

// Replace modal select options
salesCode = salesCode.replace(
  '<option value="CRUDE_OIL">Dầu dừa thô xuất xưởng</option>',
  '<option value="CRUDE_OIL">Dầu thô xuất xưởng</option>'
);
salesCode = salesCode.replace(
  '<option value="FILTERED_OIL">Dầu dừa lọc sạch (khung bản / ly tâm)</option>',
  '<option value="FILTERED_OIL">Dầu lọc sạch (khung bản / ly tâm)</option>'
);

// Ensure fallback in table row replaces 'Dầu dừa ' / 'Cám dừa '
salesCode = salesCode.replace(
  'const def = PRODUCT_DEFINITIONS[inv.productType] || {',
  `const rawDef = PRODUCT_DEFINITIONS[inv.productType];
                  const def = rawDef ? {
                    ...rawDef,
                    name: rawDef.name.replace(/^Dầu dừa /i, "Dầu ").replace(/^Cám dừa /i, "Cám ")
                  } : {`
);

fs.writeFileSync(salesPath, salesCode, 'utf8');
console.log('Updated sales-invoice-screen.tsx successfully!');

// 2. Update two-sales-donut-charts.tsx if exists
const donutPath = 'apps/web/components/two-sales-donut-charts.tsx';
if (fs.existsSync(donutPath)) {
  let donutCode = fs.readFileSync(donutPath, 'utf8');
  donutCode = donutCode.replace('name: "Dầu dừa thô",', 'name: "Dầu thô",');
  donutCode = donutCode.replace('name: "Dầu dừa lọc",', 'name: "Dầu lọc",');
  fs.writeFileSync(donutPath, donutCode, 'utf8');
  console.log('Updated two-sales-donut-charts.tsx successfully!');
}

// 3. Update dashboard.tsx if exists
const dashPath = 'apps/web/pages/dashboard.tsx';
if (fs.existsSync(dashPath)) {
  let dashCode = fs.readFileSync(dashPath, 'utf8');
  dashCode = dashCode.replace('? "Cám dừa nâu"', '? "Cám nâu"');
  dashCode = dashCode.replace('? "Cám dừa trắng"', '? "Cám trắng"');
  dashCode = dashCode.replace('? "Cám dừa nguyên"', '? "Cám nguyên"');
  dashCode = dashCode.replace(': "Cám dừa";', ': "Cám";');
  fs.writeFileSync(dashPath, dashCode, 'utf8');
  console.log('Updated dashboard.tsx successfully!');
}
