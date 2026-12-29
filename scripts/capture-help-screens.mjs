import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const base = process.env.CASHGO_HELP_URL || 'http://127.0.0.1:5175';
const api = process.env.CASHGO_HELP_API || 'http://127.0.0.1:3212/api';
const out = resolve('tmp/help-video/current');
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const session = await (await fetch(api + '/auth/login', {
  method: 'POST', headers: {'content-type':'application/json'},
  body: JSON.stringify({ identifier: process.env.CASHGO_HELP_USER || 'admin@cashgo.test',
    password: process.env.CASHGO_HELP_PASSWORD || 'admin12345', businessId: 1 })
})).json();
if (!session.accessToken) throw Error('No se pudo iniciar sesión en la base de demostración.');
const page = await browser.newPage({viewport:{width:1440,height:810}, deviceScaleFactor:1});
await page.addInitScript(s => localStorage.setItem('cashgo-auth-session',JSON.stringify({state:s,version:0})),session);
const manifest = process.env.CASHGO_HELP_ONLY ? JSON.parse(await readFile(resolve(out,'manifest.json'),'utf8')) : {};
let guide, index;
const button = name => page.getByRole('button',{name,exact:typeof name === 'string'}).first();
const heading = name => page.getByRole('heading',{name,exact:typeof name === 'string'}).first();
const tab = name => page.getByRole('tab',{name,exact:typeof name === 'string'}).first();
const dialog = () => page.getByRole('dialog').last();
const words = name => page.getByText(name,{exact:typeof name === 'string'}).first();
const field = name => page.getByLabel(name).first();
async function go(path) {
  await page.goto(base+path);
  await page.locator('main, h1').first().waitFor({timeout:18000});
  await page.waitForTimeout(650);
}
// Keep demonstration contact details out of public training assets. Only modify
// the screenshot DOM, then restore it before the original interaction.
async function safeScreenshot(file) {
  await page.evaluate(() => {
    const replacements = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const redact = value => value
      .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, 'contacto@example.com')
      .replace(/(?:\+57[ -]?)?\b\d{10,13}\b/g, '••••••••••')
      .replace(/Juliana Perez|Maria Torres|DannaLu/g, 'Cliente demo')
      .replace(/Jose Admin/g, 'Administrador demo');
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement?.closest('script, style, textarea')) continue;
      const original = node.nodeValue, changed = redact(original);
      if (changed !== original) { replacements.push([node, original]); node.nodeValue = changed; }
    }
    const inputs = [...document.querySelectorAll('input,textarea')].filter(el => redact(el.value) !== el.value);
    const oldStyles = inputs.map(el => [el, el.style.filter]);
    inputs.forEach(el => el.style.filter = 'blur(6px)');
    window.__restoreTutorialCapture = () => {
      replacements.forEach(([node, original]) => { node.nodeValue = original; });
      oldStyles.forEach(([el, filter]) => { el.style.filter = filter; });
    };
  });
  try { await page.screenshot({path:resolve(out,file),animations:'disabled'}); }
  finally { await page.evaluate(() => window.__restoreTutorialCapture?.()); }
}
async function shot(locator, action = null) {
  await locator.waitFor({state:'visible',timeout:10000});
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await locator.boundingBox();
  if (!box) throw Error('No se encontró el elemento de enfoque');
  const file = guide+'-'+index+'.png';
  await safeScreenshot(file);
  const scene={file,box,action:!!action};
  if(action){
    await action();
    await page.waitForTimeout(650);
    const after=guide+'-'+index+'-after.png';
    await safeScreenshot(after);
    scene.after=after;
  }
  manifest[guide].push(scene);
  index++;
}
async function tutorial(id, steps) {
  if (process.env.CASHGO_HELP_ONLY && !process.env.CASHGO_HELP_ONLY.split(',').includes(id)) return;
  guide=id;index=0;manifest[id]=[];
  try {await steps(); console.log(id,manifest[id].length,'capturas');}
  catch(error){console.error(id,'paso',index+1,error.message); process.exitCode=1;}
  await writeFile(resolve(out,'manifest.json'),JSON.stringify(manifest,null,2));
}
const open = async name => {await button(name).click(); await page.waitForTimeout(500);};
const close = async () => {await page.keyboard.press('Escape');await page.waitForTimeout(250);};
try {
await tutorial('inicio',async()=>{
 await go('/dashboard');
 await shot(button(/Cashgo Numeric Demo/));
 await shot(heading('Ventas y cobros de hoy'));
 await shot(heading('Alertas de inventario'));
 await shot(heading('Acciones del día'));
});
await tutorial('ventas',async()=>{
 await go('/sales');
 await shot(button('Registrar venta'),()=>button('Registrar venta').click());
 await page.waitForTimeout(500);
 await shot(words('Agua mineral 600ml'),()=>words('Agua mineral 600ml').click());
 await shot(button(/Ir al cobro/),()=>button(/Ir al cobro/).click());
 await go('/sales/24');
 await shot(tab(/Pagos/),()=>tab(/Pagos/).click());
 // Simulate a restaurant in this browser only, without changing the demo business
 // or registering any order. The actual tables workspace renders the fixture.
 const restaurantUser={...session.user,businessCategory:'restaurant_fast_food',businessName:'Restaurante Demo',
   businesses:session.user.businesses.map(b=>String(b.id)==='1'?{...b,businessCategory:'restaurant_fast_food',businessName:'Restaurante Demo'}:b)};
 const now=new Date().toISOString();
 await page.route('**/api/auth/me',route=>route.fulfill({json:restaurantUser}));
 await page.route('**/api/restaurant/workspace',route=>route.fulfill({json:{
   zones:[{id:1,name:'Sala principal',sortOrder:0}],
   tables:Array.from({length:8},(_,i)=>({id:i+1,zoneId:1,name:'Mesa '+(i+1),sortOrder:i})),
   orders:[{id:10,tableId:2,businessId:1,status:'OPEN',employeeId:1,employeeName:'Mesero demo',guestCount:2,comment:'',openedAt:now,updatedAt:now,items:[{id:'10',productId:'1',productName:'Almuerzo de la casa',quantity:2,unitPrice:23000,note:'',modifiers:[]}]}]
 }}));
 try {
   await go('/sales/new');
   await shot(button(/Disponible.*Mesa 1/),()=>button(/Disponible.*Mesa 1/).click());
   await shot(button(/En servicio.*Mesa 2/),()=>button(/En servicio.*Mesa 2/).click());
 } finally {
   await page.unroute('**/api/auth/me');
   await page.unroute('**/api/restaurant/workspace');
 }
});
await tutorial('domicilios',async()=>{
 await go('/deliveries');
 await shot(button('Crear nuevo domicilio'),()=>button('Crear nuevo domicilio').click());
 await shot(words('Agua mineral 600ml'),()=>words('Agua mineral 600ml').click());
 await go('/deliveries');
 await shot(heading('En preparación'));
 await shot(heading('Órdenes en reparto'));
});
await tutorial('movimientos',async()=>{
 await go('/cash-register');
 await shot(heading('Turno de caja'));
 await shot(button(/Ingreso o retiro/),()=>button(/Ingreso o retiro/).click());
 await go('/movements');
 await shot(heading('Registro de movimientos'));
 await go('/cash-register');
 await shot(button(/Contar efectivo/),()=>button(/Contar efectivo/).click());
});
await tutorial('facturacion',async()=>{
 await go('/billing');
 await shot(button('Configuración fiscal'));
 await shot(button('Facturar venta'),()=>button('Facturar venta').click());
 await go('/billing?invoice=1');
 await shot(tab('Resumen'));
 await shot(tab(/Fiscal/),()=>tab(/Fiscal/).click());
});
await tutorial('cotizaciones',async()=>{
 await go('/quotes');
 await shot(button('Crear cotización'),()=>button('Crear cotización').click());
 const products=page.getByRole('link',{name:/Cotizar productos/}).first();
 await shot(products,()=>products.click());
 await go('/quotes');
 await shot(button('Ver detalle'),()=>button('Ver detalle').click());
 await shot(dialog());
});
await tutorial('estadisticas',async()=>{
 await go('/reports');
 const date = field('Fecha del reporte');
 await shot(date,()=>date.fill('2026-08-10'));
 await shot(button('Ventas'));
 await shot(button('Gastos'),()=>button('Gastos').click());
 await shot(button('Empleados'),()=>button('Empleados').click());
});
await tutorial('inventario',async()=>{
 await go('/inventory');
 await shot(page.getByRole('searchbox').first());
 await shot(button('Registrar compra'),()=>button('Registrar compra').click());
 await shot(button('Registrar manualmente'),()=>button('Registrar manualmente').click());
 await go('/inventory');
 await shot(button('Abrir auditorías'),()=>button('Abrir auditorías').click());
});
await tutorial('productos',async()=>{
 await go('/products');
 await shot(button('Crear producto'),()=>button('Crear producto').click());
 await shot(page.locator('main').first());
 await go('/products');
 await shot(button(/Editar/),()=>button(/Editar/).click());
 await go('/products');
 await shot(button(/Carga masiva/),()=>button(/Carga masiva/).click());
});
await tutorial('gastos',async()=>{
 await go('/expenses');
 await shot(button(/Administrar categorías/),()=>button(/Administrar categorías/).click());
 await go('/expenses');
 await shot(button('Nuevo gasto'),()=>button('Nuevo gasto').click());
 await shot(field(/valor del gasto/i),()=>field(/valor del gasto/i).fill('45000'));
 await go('/expenses');
 await shot(heading('Gastos registrados'));
});
await tutorial('empleados',async()=>{
 await go('/employees');
 await shot(button('Crear empleado'),()=>button('Crear empleado').click());
 await shot(dialog());
 await go('/employees');
 await shot(heading('Empleados registrados'));
 await shot(button('Editar'),()=>button('Editar').click());
});
await tutorial('dinero',async()=>{
 await go('/planes');
 await shot(heading('Plan Básico'));
 await shot(heading('Plan Pro'));
 await shot(heading('Amplía tu cupo de facturación'));
 await shot(button('Continuar a CashGo'));
});
await tutorial('clientes',async()=>{
 await go('/customers');
 await shot(button('Crear cliente'),()=>button('Crear cliente').click());
 await go('/customers');
 await shot(heading(/Clientes registrados/));
 await shot(button(/^(Detalle|Ver detalle)$/),()=>button(/^(Detalle|Ver detalle)$/).click());
 await shot(tab(/Por cobrar/),()=>tab(/Por cobrar/).click());
});
await tutorial('proveedores',async()=>{
 await go('/suppliers');
 await shot(button('Crear proveedor'),()=>button('Crear proveedor').click());
 await go('/suppliers');
 await shot(button('Con saldo'),()=>button('Con saldo').click());
 await go('/suppliers');
 const provider = page.getByRole('row').filter({hasText:'Distribuidora Andina'}).getByRole('button',{name:'Detalle'});
 await shot(provider,()=>provider.click());
 await shot(tab(/Por pagar/),()=>tab(/Por pagar/).click());
});
await tutorial('configuracion',async()=>{
 await go('/settings');
 await shot(heading('Negocio'));
 await go('/settings?tab=billing');
 await shot(heading('Facturación electrónica'));
 await go('/settings');
 await shot(button(/Catálogo virtual/),()=>button(/Catálogo virtual/).click());
 await go('/settings?tab=print');
 await shot(tab('Impresión'));
});
} finally {await browser.close();}
