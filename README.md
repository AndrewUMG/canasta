# Canasta · Tu súper, en orden

Lista de supermercado para Guatemala, pensada para celular. Sitio estático: sin servidor, sin registro.

- Catálogo por categorías con buscador y productos propios
- Varias listas, repetir listas, marcar como comprado
- Precios en quetzales con historial y comparación
- PDF, WhatsApp e impresión
- Respaldo e importación de datos (todo se guarda en el navegador)

## Probar en la computadora

    python -m http.server 8000

y abrir http://localhost:8000

## Agregar productos al catálogo

Editar `js/catalogo.js`, con el formato `Nombre|unidad` separado por `;`.

jsPDF 2.5.2 (licencia MIT) incluido en `vendor/`.
