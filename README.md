# Reposición de Tarjetas por Sucursal

**Reposición de Tarjetas por Sucursal** es una aplicación web diseñada para la jefa de sucursales de un banco.
Permite saber rápidamente cuántas tarjetas de crédito se entregaron, cuánto stock queda disponible y cuántas tarjetas pedir por sucursal y tipo de tarjeta.
Reemplaza el cruce manual de múltiples archivos de Excel con un cálculo automático, visual y ordenado por prioridad.

## Cómo usarla

### En línea (GitHub Pages)
- Enlace de la aplicación: `https://TU-USUARIO.github.io/TU-REPOSITORIO/` *(reemplazar con la URL publicada en GitHub Pages)*.
- Funciona completamente en el navegador (archivos estáticos `index.html`, `style.css` y `app.js`), sin servidor ni base de datos, y es adaptable a celular.

### De forma local
1. Abre la carpeta del proyecto (`C:\Proyectos\app_reposicion`).
2. Haz **doble clic en `index.html`** para abrirla directamente en tu navegador web.
3. Carga un archivo `.csv` o agrega filas manualmente, filtra por sucursal si lo deseas y pulsa **"Calcular reposición"**.

## Formato del CSV y archivos de ejemplo

El archivo CSV debe incluir el siguiente encabezado y columnas:

```csv
sucursal,tipo_tarjeta,stock_inicial,recibidas,entregadas,dias_reposicion
```

- **`sucursal`**: nombre de la sucursal (texto).
- **`tipo_tarjeta`**: categoría de tarjeta, por ejemplo `Clásica`, `Oro` o `Platinum` (texto).
- **`stock_inicial`**: cantidad de tarjetas disponibles al inicio del período.
- **`recibidas`**: tarjetas recibidas durante el período.
- **`entregadas`**: tarjetas entregadas en los últimos 30 días.
- **`dias_reposicion`**: días que tarda en llegar un pedido de reposición.

Archivos de prueba incluidos en esta carpeta:
- **`datos_tarjetas.csv`**: contiene 12 filas válidas de ejemplo distribuidas en 4 sucursales (`Arequipa`, `Cusco`, `Iquitos`, `Piura`) y 3 tipos de tarjeta (`Clásica`, `Oro`, `Platinum`), que producen filas en estados `URGENTE`, `PEDIR` y `OK`.
- **`datos_tarjetas_invalidos.csv`**: contiene 6 filas con errores intencionales para probar la validación (campo `stock_inicial` vacío, valor negativo en `recibidas`, texto `"diez"` en campo numérico, `tipo_tarjeta` vacío, `entregadas` mayor que `stock_inicial + recibidas` y `dias_reposicion` en `0`).

## Fórmulas del cálculo

Para cada fila válida, la aplicación calcula:

- **Stock actual** = `stock_inicial + recibidas - entregadas`
- **Consumo diario** = `entregadas / 30`
- **Stock de seguridad** = `consumo diario × 5` días
- **Punto de reorden** = `consumo diario × dias_reposicion + stock de seguridad`
- **Días de cobertura** = `stock actual / consumo diario` *(si el consumo es `0`, se muestra `"Sin consumo"`)*
- **Tarjetas a pedir** = `(consumo diario × 30 + punto de reorden) - stock actual`, redondeado hacia arriba y con mínimo `0`
- **Estado**:
  - **URGENTE** (rojo): `stock actual <= consumo diario × dias_reposicion` (el stock se agota antes de que llegue el pedido).
  - **PEDIR** (amarillo): `stock actual <= punto de reorden` (sin ser urgente).
  - **OK** (verde): en cualquier otro caso.

La tabla principal muestra las columnas clave ordenadas por urgencia e incluye un botón **"Ver detalle"** por fila para consultar el desglose completo del cálculo, además de un resumen superior con los totales y un filtro por sucursal.

## Reglas de validación

Las filas inválidas no se incluyen en los cálculos ni en los totales y se muestran en una lista aparte con el motivo del error:

- No se aceptan campos vacíos (`sucursal`, `tipo_tarjeta` ni campos numéricos).
- No se acepta texto ni valores no numéricos en los campos numéricos.
- No se aceptan valores negativos.
- `dias_reposicion` no puede ser `0`.
- `entregadas` no puede superar a `stock_inicial + recibidas`.

## Nota de privacidad y alcance

Esta aplicación solo utiliza **cantidades ficticias y agregadas** por sucursal y tipo de tarjeta: **no solicita ni muestra números de tarjeta ni datos personales de clientes**, y **no requiere claves de API** ni conexión a servicios externos.
