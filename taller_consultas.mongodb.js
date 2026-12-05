// ============================================================================
// TALLER PRÁCTICO DE BASES DE DATOS NoSQL (MongoDB Atlas)
// Especialización en Ciencia de Datos - UPTC
// Estudiante: Edward Julián Bonilla Aparicio - Código 201920198
// Base de datos: ecommerce_taller (clientes, ordenes, productos)
// La conexión se configura en la extensión MongoDB for VS Code.
//
// CRITERIOS
//  - Orden válida: estado distinto de 'Cancelada'.
//  - precio_base es texto ("$47.38"): se limpia y convierte a número.
//  - Ejecución: use('ecommerce_taller') y luego cada consulta por selección.
// ============================================================================

use('ecommerce_taller');

// Utilidades de limpieza (incluirlas en la selección cuando una consulta las use)
// aNumero: convierte precios guardados como número o como texto ("$340").
const aNumero = (campo) => ({
  $convert: {
    input: {
      $trim: {
        input: {
          $replaceAll: {
            input: { $replaceAll: { input: { $toString: campo }, find: { $literal: '$' }, replacement: '' } },
            find: ',', replacement: ''
          }
        }
      }
    },
    to: 'double', onError: null, onNull: null
  }
});
// metodoPago: unifica variantes ('TC', 'tarjeta_credito' -> 'Tarjeta'; 'pse' -> 'PSE').
const metodoPago = {
  $switch: {
    branches: [
      { case: { $in: ['$metodo_pago', ['Tarjeta', 'TC', 'tarjeta_credito']] }, then: 'Tarjeta' },
      { case: { $in: ['$metodo_pago', ['PSE', 'pse']] }, then: 'PSE' }
    ],
    default: '$metodo_pago'
  }
};
const limpiarPrecio = { $addFields: { 'items.precio_unit': aNumero('$items.precio_unit') } };

// ===================== NIVEL 1: BAJO =====================

// Consulta 1: Inspección inicial de documentos
({
  cliente: db.clientes.findOne(),
  orden: db.ordenes.findOne(),
  producto: db.productos.findOne()
});
// Interpretación: Los tres documentos confirman la estructura: dirección y atributos anidados, items como arreglo y precio_base como texto.

// Consulta 2: Productos de la categoría 'Hogar'
db.productos.find(
  { categoria: 'Hogar' },
  { _id: 0, sku: 1, nombre: 1, marca: 1, stock: 1 }
);
// Interpretación: Hay 23 productos en la categoría Hogar.

// Consulta 3: Productos con stock <= 15, de menor a mayor
db.productos.find({ stock: { $lte: 15 } }).sort({ stock: 1 });
// Interpretación: 6 productos tienen 15 unidades o menos; el más crítico tiene 3. Son candidatos a reposición.

// Consulta 4: Órdenes canceladas o devueltas
db.ordenes.find(
  { estado: { $in: ['Cancelada', 'Devuelta'] } },
  { _id: 1, id_cliente: 1, estado: 1, total_orden: 1 }
);
// Interpretación: 995 de 1500 órdenes están canceladas o devueltas (66,3 %). Es una proporción muy alta que conviene investigar.

// Consulta 5: Clientes con ciudad nula o inexistente (conteo y primeros 5)
// { ciudad: null } incluye tanto el valor null como el campo ausente.
({
  total: db.clientes.countDocuments({ ciudad: null }),
  primeros5: db.clientes.find({ ciudad: null }).limit(5).toArray()
});
// Interpretación: 10 clientes no tienen ciudad registrada.

// Consulta 6: Clientes de Colombia o Cuba
db.clientes.find(
  { 'direccion.pais': { $in: ['Colombia', 'Cuba'] } },
  { _id: 0, nombre: 1, email: 1, segmento: 1 }
);
// Interpretación: 3 clientes tienen dirección en Colombia o Cuba.

// Consulta 7: Productos color Negro y talla XL, por peso descendente
db.productos.find({ 'atributos.color': 'Negro', 'atributos.talla': 'XL' })
  .sort({ 'atributos.peso_kg': -1 });
// Interpretación: 5 productos son de color Negro y talla XL; el peso va de 2,82 kg a 0,37 kg.

// Consulta 8: Órdenes Web con total estrictamente entre 500 y 1500
db.ordenes.find({ canal_venta: 'Web', total_orden: { $gt: 500, $lt: 1500 } });
// Interpretación: 51 órdenes del canal Web están entre 500 y 1500. El filtro incluye todos los estados.

// Consulta 9: Correos del dominio @example.net
db.clientes.find({ email: { $regex: /@example\.net$/i } });
// Interpretación: 97 clientes usan el dominio @example.net.

// Consulta 10: 10 órdenes con mayor tiempo de entrega
db.ordenes.find({}, { _id: 1, canal_venta: 1, estado: 1, tiempo_entrega_dias: 1 })
  .sort({ tiempo_entrega_dias: -1, _id: 1 })
  .limit(10);
// Interpretación: El mayor tiempo de entrega es 120 días, un valor extremo que sugiere problemas logísticos o de calidad de datos.

// ===================== NIVEL 2: MEDIO =====================

// Consulta 11: Órdenes del primer trimestre de 2026
db.ordenes.countDocuments({
  fecha_orden: { $gte: ISODate('2026-01-01'), $lt: ISODate('2026-04-01') }
});
// Interpretación: 168 órdenes se realizaron en el primer trimestre de 2026.

// Consulta 12: Órdenes con 3 productos distintos pagadas con Tarjeta
db.ordenes.find({
  metodo_pago: { $in: ['Tarjeta', 'TC', 'tarjeta_credito'] },  // variantes de tarjeta
  items: { $size: 3 },
  $expr: { $eq: [{ $size: { $setUnion: ['$items.id_producto', []] } }, 3] }
});
// Interpretación: 125 órdenes con 3 productos distintos se pagaron con tarjeta, al unificar Tarjeta, TC y tarjeta_credito.

// Consulta 13: Algún ítem con cantidad >= 5 y precio_unit > 100
// La segunda condición recupera los precios guardados como texto.
db.ordenes.find({
  $or: [
    { items: { $elemMatch: { cantidad: { $gte: 5 }, precio_unit: { $gt: 100 } } } },
    {
      $expr: {
        $anyElementTrue: [{
          $map: {
            input: '$items', as: 'i', in: {
              $and: [
                { $gte: ['$$i.cantidad', 5] }, { $gt: [aNumero('$$i.precio_unit'), 100] }]
            }
          }
        }]
      }
    }
  ]
});
// Interpretación: 1212 órdenes tienen al menos un ítem con 5 o más unidades y precio mayor a 100, incluidos precios guardados como texto.

// Consulta 14: Ventas por canal y estado
db.ordenes.aggregate([
  {
    $group: {
      _id: { canal: '$canal_venta', estado: '$estado' },
      total_ordenes: { $sum: 1 },
      ingreso_total: { $sum: '$total_orden' },
      ticket_promedio: { $avg: '$total_orden' }
    }
  },
  {
    $project: {
      _id: 0, canal_venta: '$_id.canal', estado: '$_id.estado', total_ordenes: 1,
      ingreso_total: { $round: ['$ingreso_total', 2] },
      ticket_promedio: { $round: ['$ticket_promedio', 2] }
    }
  },
  { $sort: { canal_venta: 1, ingreso_total: -1 } }
]);
// Interpretación: 9 combinaciones de canal y estado. El mayor ingreso es Web-Cancelada (755.255,92), es decir, valor que no se concretó.

// Consulta 15: Clientes por país y segmento
db.clientes.aggregate([
  { $group: { _id: { pais: '$direccion.pais', segmento: '$segmento' }, clientes: { $sum: 1 } } },
  { $sort: { clientes: -1, _id: 1 } }
]);
// Interpretación: 260 combinaciones de país y segmento, muy dispersas; la mayor es Martinique-VIP con 5 clientes.

// Consulta 16: Top 10 productos más vendidos (sin canceladas)
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $unwind: '$items' },
  { $group: { _id: '$items.id_producto', unidades: { $sum: '$items.cantidad' } } },
  { $sort: { unidades: -1, _id: 1 } },
  { $limit: 10 }
]);
// Interpretación: El producto 13 lidera con 342 unidades, seguido del 6 (298) y el 41 (275).

// Consulta 17: Tiempo de entrega por método de pago (órdenes entregadas)
// Se excluyen tiempos negativos por ser errores de calidad de datos.
db.ordenes.aggregate([
  { $match: { estado: 'Entregada', tiempo_entrega_dias: { $gte: 0 } } },
  {
    $group: {
      _id: metodoPago,
      minimo: { $min: '$tiempo_entrega_dias' },
      promedio: { $avg: '$tiempo_entrega_dias' },
      maximo: { $max: '$tiempo_entrega_dias' },
      ordenes: { $sum: 1 }
    }
  },
  { $sort: { promedio: -1 } }
]);
// Interpretación: Efectivo tiene la entrega promedio más alta (52,8 días), frente a PSE (47,0) y Tarjeta (46,6). Es una asociación, no una causa.

// Consulta 18: Porcentaje de órdenes con y sin reseña
db.ordenes.aggregate([
  {
    $group: {
      _id: null,
      total: { $sum: 1 },
      sin_resena: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$resena', null] }, null] }, 1, 0] } }
    }
  },
  {
    $project: {
      _id: 0, total: 1, sin_resena: 1,
      con_resena: { $subtract: ['$total', '$sin_resena'] },
      pct_sin_resena: { $round: [{ $multiply: [{ $divide: ['$sin_resena', '$total'] }, 100] }, 2] },
      pct_con_resena: { $round: [{ $multiply: [{ $divide: [{ $subtract: ['$total', '$sin_resena'] }, '$total'] }, 100] }, 2] }
    }
  }
]);
// Interpretación: 147 órdenes (9,8 %) no tienen reseña y 1353 (90,2 %) sí.

// Consulta 19: Clientes registrados por año
db.clientes.aggregate([
  { $group: { _id: { $year: '$fecha_registro' }, clientes: { $sum: 1 } } },
  { $sort: { _id: 1 } }
]);
// Interpretación: Los registros van de 1997 a 2026, entre 5 y 15 clientes por año.

// Consulta 20: Stock y SKUs por categoría (más de 500 unidades)
db.productos.aggregate([
  { $group: { _id: '$categoria', stock_total: { $sum: '$stock' }, skus: { $addToSet: '$sku' } } },
  { $match: { stock_total: { $gt: 500 } } },
  { $project: { stock_total: 1, skus_distintos: { $size: '$skus' } } },
  { $sort: { stock_total: -1 } }
]);
// Interpretación: Las 4 categorías superan 500 unidades; Hogar tiene el mayor stock (2465 en 23 SKU).

// ===================== NIVEL 3: ALTO =====================

// Consulta 21: Valor del inventario por categoría
db.productos.aggregate([
  { $addFields: { precio_num: aNumero('$precio_base') } },
  {
    $group: {
      _id: '$categoria',
      valor_inventario: { $sum: { $multiply: ['$precio_num', '$stock'] } },
      unidades: { $sum: '$stock' }
    }
  },
  { $project: { unidades: 1, valor_inventario: { $round: ['$valor_inventario', 2] } } },
  { $sort: { valor_inventario: -1 } }
]);
// Interpretación: Ropa tiene el mayor valor de inventario (523.011,35) aunque Hogar tiene más unidades.

// Consulta 22: Gasto y órdenes por segmento de cliente
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $lookup: { from: 'clientes', localField: 'id_cliente', foreignField: '_id', as: 'cliente' } },
  { $unwind: '$cliente' },
  { $group: { _id: '$cliente.segmento', gasto_total: { $sum: '$total_orden' }, ordenes: { $sum: 1 } } },
  { $project: { ordenes: 1, gasto_total: { $round: ['$gasto_total', 2] } } },
  { $sort: { gasto_total: -1 } }
]);
// Interpretación: Retail lidera el gasto válido (1.108.170,51); VIP no es el segmento que más gasta.

// Consulta 23: Ingresos y unidades por categoría y marca
// Se consideran solo órdenes válidas, porque se piden ingresos reales.
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $unwind: '$items' },
  limpiarPrecio,
  { $lookup: { from: 'productos', localField: 'items.id_producto', foreignField: '_id', as: 'p' } },
  { $unwind: '$p' },
  {
    $group: {
      _id: { categoria: '$p.categoria', marca: '$p.marca' },
      ingresos: { $sum: { $multiply: ['$items.cantidad', '$items.precio_unit'] } },
      unidades: { $sum: '$items.cantidad' }
    }
  },
  { $project: { unidades: 1, ingresos: { $round: ['$ingresos', 2] } } },
  { $sort: { ingresos: -1 } }
]);
// Interpretación: 80 combinaciones de categoría y marca; la primera es Hogar-Garcia PLC (133.001,55).

// Consulta 24: Top 10 clientes VIP
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $group: { _id: '$id_cliente', ordenes: { $sum: 1 }, ticket_promedio: { $avg: '$total_orden' }, gasto_total: { $sum: '$total_orden' } } },
  { $sort: { gasto_total: -1 } },
  { $lookup: { from: 'clientes', localField: '_id', foreignField: '_id', as: 'c' } },
  { $unwind: '$c' },
  { $limit: 10 },
  {
    $project: {
      nombre: '$c.nombre', email: '$c.email', pais: '$c.direccion.pais', ordenes: 1,
      ticket_promedio: { $round: ['$ticket_promedio', 2] },
      gasto_total: { $round: ['$gasto_total', 2] }
    }
  }
]);
// Interpretación: El cliente 273 encabeza el Top 10 con 46.806,97 en 9 órdenes.

// Consulta 25: Ítems con diferencia de precio mayor al 20 %
db.ordenes.aggregate([
  { $unwind: '$items' },
  limpiarPrecio,
  { $lookup: { from: 'productos', localField: 'items.id_producto', foreignField: '_id', as: 'p' } },
  { $unwind: '$p' },
  { $addFields: { precio_catalogo: aNumero('$p.precio_base') } },
  { $match: { precio_catalogo: { $gt: 0 } } },
  { $addFields: { diferencia_pct: { $multiply: [{ $divide: [{ $subtract: ['$items.precio_unit', '$precio_catalogo'] }, '$precio_catalogo'] }, 100] } } },
  { $match: { $expr: { $gt: [{ $abs: '$diferencia_pct' }, 20] } } },
  {
    $project: {
      id_producto: '$items.id_producto', producto: '$p.nombre',
      precio_unit: '$items.precio_unit', precio_catalogo: 1,
      diferencia_pct: { $round: ['$diferencia_pct', 2] }
    }
  },
  { $sort: { diferencia_pct: -1 } }
]);
// Interpretación: No hay ítems con diferencia mayor al 20 % respecto al catálogo, una vez limpiados los precios.

// Consulta 26: Productos nunca vendidos (left anti-join)
db.productos.aggregate([
  { $lookup: { from: 'ordenes', localField: '_id', foreignField: 'items.id_producto', as: 'ventas' } },
  { $match: { ventas: { $size: 0 } } },
  { $project: { sku: 1, nombre: 1, categoria: 1, stock: 1 } }
]);
// Interpretación: El resultado está vacío: todos los productos han aparecido en al menos una orden.

// Consulta 27: Tasa de cancelación por país y canal
db.ordenes.aggregate([
  { $lookup: { from: 'clientes', localField: 'id_cliente', foreignField: '_id', as: 'c' } },
  { $unwind: '$c' },
  {
    $group: {
      _id: { pais: '$c.direccion.pais', canal: '$canal_venta' },
      total: { $sum: 1 },
      canceladas: { $sum: { $cond: [{ $eq: ['$estado', 'Cancelada'] }, 1, 0] } }
    }
  },
  { $addFields: { pct_cancelacion: { $round: [{ $multiply: [{ $divide: ['$canceladas', '$total'] }, 100] }, 2] } } },
  { $sort: { pct_cancelacion: -1, total: -1 } }
]);
// Interpretación: 462 combinaciones de país y canal. Las tasas de 100 % salen de grupos pequeños (p. ej. Belgium-Web, 6 órdenes) y se deben leer con cautela.

// Consulta 28: Estacionalidad mensual
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' }, fecha_orden: { $type: 'date' } } },
  {
    $group: {
      _id: { $dateToString: { format: '%Y-%m', date: '$fecha_orden' } },
      ingresos: { $sum: '$total_orden' }, ordenes: { $sum: 1 },
      clientes: { $addToSet: '$id_cliente' }
    }
  },
  { $project: { ordenes: 1, ingresos: { $round: ['$ingresos', 2] }, clientes_unicos: { $size: '$clientes' } } },
  { $sort: { _id: 1 } }
]);
// Interpretación: 25 meses, de 2024-11 a 2026-11. El mayor ingreso fue 2026-08 (253.231,02). Los meses extremos pueden estar incompletos.

// Consulta 29: Peso enviado y tiempo de entrega por categoría
// El tiempo se promedia por línea de producto y sin valores negativos.
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $unwind: '$items' },
  { $lookup: { from: 'productos', localField: 'items.id_producto', foreignField: '_id', as: 'p' } },
  { $unwind: '$p' },
  {
    $group: {
      _id: '$p.categoria',
      peso_total_kg: { $sum: { $multiply: ['$items.cantidad', '$p.atributos.peso_kg'] } },
      entrega_promedio: { $avg: { $cond: [{ $gte: ['$tiempo_entrega_dias', 0] }, '$tiempo_entrega_dias', null] } }
    }
  },
  { $project: { peso_total_kg: { $round: ['$peso_total_kg', 2] }, entrega_promedio: { $round: ['$entrega_promedio', 2] } } },
  { $sort: { peso_total_kg: -1 } }
]);
// Interpretación: Hogar mueve el mayor peso (14.316,12 kg); Electrónica tiene la entrega promedio más alta (50,1 días).

// Consulta 30: Análisis multifacético
db.ordenes.aggregate([
  {
    $facet: {
      top_metodos_pago: [
        { $match: { estado: { $ne: 'Cancelada' } } },
        { $group: { _id: metodoPago, ingreso: { $sum: '$total_orden' } } },
        { $sort: { ingreso: -1 } }, { $limit: 5 }
      ],
      por_estado: [
        { $group: { _id: '$estado', ordenes: { $sum: 1 } } },
        { $sort: { ordenes: -1 } }
      ],
      estadisticas_total: [
        { $group: { _id: null, minimo: { $min: '$total_orden' }, promedio: { $avg: '$total_orden' }, maximo: { $max: '$total_orden' }, desviacion: { $stdDevPop: '$total_orden' } } }
      ]
    }
  }
]);
// Interpretación: Por ingreso válido: Tarjeta (2.056.111,44), PSE (1.397.265,48) y Efectivo (683.181,15). Ticket promedio 4.199,85 y desviación 2.799,78.

// ===================== NIVEL 4: MUY ALTO =====================

// Consulta 31: Ingresos mensuales, acumulado y promedio móvil de 3 meses
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' }, fecha_orden: { $type: 'date' } } },
  { $group: { _id: { $dateTrunc: { date: '$fecha_orden', unit: 'month' } }, ingresos: { $sum: '$total_orden' } } },
  {
    $setWindowFields: {
      sortBy: { _id: 1 },
      output: {
        acumulado: { $sum: '$ingresos', window: { documents: ['unbounded', 'current'] } },
        promedio_movil_3m: { $avg: '$ingresos', window: { range: [-2, 'current'], unit: 'month' } }
      }
    }
  },
  {
    $project: {
      _id: 0, mes: { $dateToString: { format: '%Y-%m', date: '$_id' } },
      ingresos: { $round: ['$ingresos', 2] }, acumulado: { $round: ['$acumulado', 2] },
      promedio_movil_3m: { $round: ['$promedio_movil_3m', 2] }
    }
  }
]);
// Interpretación: El acumulado llega a 4.136.558,07 en 2026-11; el promedio móvil permite ver la tendencia sin los picos mensuales.

// Consulta 32: Ranking de productos dentro de su categoría
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $unwind: '$items' },
  limpiarPrecio,
  { $group: { _id: '$items.id_producto', ingreso: { $sum: { $multiply: ['$items.cantidad', '$items.precio_unit'] } } } },
  { $lookup: { from: 'productos', localField: '_id', foreignField: '_id', as: 'p' } },
  { $unwind: '$p' },
  {
    $setWindowFields: {
      partitionBy: '$p.categoria', sortBy: { ingreso: -1 },
      output: {
        ranking: { $denseRank: {} },
        total_categoria: { $sum: '$ingreso', window: { documents: ['unbounded', 'unbounded'] } }
      }
    }
  },
  {
    $project: {
      categoria: '$p.categoria', producto: '$p.nombre', ranking: 1,
      ingreso: { $round: ['$ingreso', 2] },
      pct_categoria: { $round: [{ $multiply: [{ $divide: ['$ingreso', '$total_categoria'] }, 100] }, 2] }
    }
  },
  { $sort: { categoria: 1, ranking: 1 } }
]);
// Interpretación: En Deportes lidera el producto Deal, con 11,2 % del ingreso de su categoría; no hay concentración en un solo producto.

// Consulta 33: Segmentación RFM
// Reglas: Alto = recency <= 90 y frequency >= 4;
//         Medio = recency <= 180 o frequency >= 3; Bajo = resto.
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $group: { _id: '$id_cliente', ultima: { $max: '$fecha_orden' }, frequency: { $sum: 1 }, monetary: { $sum: '$total_orden' } } },
  { $setWindowFields: { output: { fecha_max: { $max: '$ultima', window: { documents: ['unbounded', 'unbounded'] } } } } },
  { $addFields: { recency: { $dateDiff: { startDate: '$ultima', endDate: '$fecha_max', unit: 'day' } } } },
  {
    $addFields: {
      nivel: {
        $switch: {
          branches: [
            { case: { $and: [{ $lte: ['$recency', 90] }, { $gte: ['$frequency', 4] }] }, then: 'Alto' },
            { case: { $or: [{ $lte: ['$recency', 180] }, { $gte: ['$frequency', 3] }] }, then: 'Medio' }
          ],
          default: 'Bajo'
        }
      }
    }
  },
  { $project: { recency: 1, frequency: 1, monetary: { $round: ['$monetary', 2] }, nivel: 1 } },
  { $sort: { monetary: -1 } }
]);
// Interpretación: Se clasificaron 286 clientes. Los de mayor gasto (273, 116, 23) quedan en nivel Alto.

// Consulta 34: Cohortes de retención (formato pivoteado)
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $lookup: { from: 'clientes', localField: 'id_cliente', foreignField: '_id', as: 'c' } },
  { $unwind: '$c' },
  { $addFields: { cohorte: { $year: '$c.fecha_registro' }, anio: { $year: '$fecha_orden' } } },
  { $match: { $expr: { $gte: ['$anio', '$cohorte'] } } },
  { $group: { _id: { cohorte: '$cohorte', anio: '$anio' }, clientes: { $addToSet: '$id_cliente' } } },
  { $sort: { '_id.anio': 1 } },
  { $group: { _id: '$_id.cohorte', compras: { $push: { k: { $toString: '$_id.anio' }, v: { $size: '$clientes' } } } } },
  { $replaceRoot: { newRoot: { $mergeObjects: [{ cohorte: '$_id' }, { $arrayToObject: '$compras' }] } } },
  { $sort: { cohorte: 1 } }
]);
// Interpretación: Varias cohortes antiguas siguen comprando en 2025 y 2026. El año 2024 solo tiene datos desde noviembre y no es comparable.

// Consulta 35: Market basket - 10 pares más frecuentes
db.ordenes.aggregate([
  { $project: { productos: { $setUnion: ['$items.id_producto', []] } } },
  { $match: { 'productos.1': { $exists: true } } },
  { $project: { a: '$productos', b: '$productos' } },
  { $unwind: '$a' },
  { $unwind: '$b' },
  { $match: { $expr: { $lt: ['$a', '$b'] } } },
  { $group: { _id: { prodA: '$a', prodB: '$b' }, soporte: { $sum: 1 } } },
  { $sort: { soporte: -1, _id: 1 } },
  { $limit: 10 }
]);
// Interpretación: El par de productos 8 y 31 es el más frecuente, con 10 órdenes. El soporte es bajo (menos del 1 %) para decidir combos.

// Consulta 36: Días promedio entre compras por cliente
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  {
    $setWindowFields: {
      partitionBy: '$id_cliente', sortBy: { fecha_orden: 1 },
      output: { fecha_anterior: { $shift: { output: '$fecha_orden', by: -1 } } }
    }
  },
  { $match: { fecha_anterior: { $ne: null } } },
  {
    $group: {
      _id: '$id_cliente',
      dias_promedio: { $avg: { $dateDiff: { startDate: '$fecha_anterior', endDate: '$fecha_orden', unit: 'day' } } },
      recompras: { $sum: 1 }
    }
  },
  { $project: { recompras: 1, dias_promedio: { $round: ['$dias_promedio', 1] } } },
  { $sort: { dias_promedio: 1 } }
]);
// Interpretación: 259 clientes tienen recompra. Algunos regresan en una semana en promedio, con muy pocas observaciones cada uno.

// Consulta 37: Anomalías por Z-score dentro del segmento
db.ordenes.aggregate([
  { $lookup: { from: 'clientes', localField: 'id_cliente', foreignField: '_id', as: 'c' } },
  { $unwind: '$c' },
  {
    $setWindowFields: {
      partitionBy: '$c.segmento',
      output: {
        media: { $avg: '$total_orden', window: { documents: ['unbounded', 'unbounded'] } },
        desv: { $stdDevPop: '$total_orden', window: { documents: ['unbounded', 'unbounded'] } }
      }
    }
  },
  { $match: { desv: { $gt: 0 } } },
  { $addFields: { z: { $divide: [{ $subtract: ['$total_orden', '$media'] }, '$desv'] } } },
  { $match: { z: { $gt: 2.5 } } },
  { $project: { segmento: '$c.segmento', total_orden: 1, media: { $round: ['$media', 2] }, z: { $round: ['$z', 2] }, etiqueta: { $literal: 'Anomalía' } } },
  { $sort: { z: -1 } }
]);
// Interpretación: 24 órdenes superan 2,5 desviaciones sobre la media de su segmento; la mayor tiene z = 3,97. Son casos para revisar, no fraude probado.

// Consulta 38: Integridad referencial y consistencia financiera
db.ordenes.aggregate([
  {
    $facet: {
      totales_inconsistentes: [
        { $addFields: { suma_items: { $sum: { $map: { input: '$items', as: 'i', in: { $multiply: ['$$i.cantidad', aNumero('$$i.precio_unit')] } } } } } },
        { $addFields: { diferencia: { $abs: { $subtract: ['$total_orden', '$suma_items'] } } } },
        { $match: { diferencia: { $gt: 0.01 } } },
        { $group: { _id: null, cantidad: { $sum: 1 }, ejemplos: { $firstN: { n: 10, input: { id: '$_id', total_orden: '$total_orden', suma_items: '$suma_items' } } } } }
      ],
      clientes_inexistentes: [
        { $lookup: { from: 'clientes', localField: 'id_cliente', foreignField: '_id', as: 'c' } },
        { $match: { c: { $size: 0 } } },
        { $group: { _id: null, cantidad: { $sum: 1 }, ejemplos: { $firstN: { n: 10, input: { id: '$_id', id_cliente: '$id_cliente' } } } } }
      ]
    }
  }
]);
// Interpretación: No se encontraron totales inconsistentes (tolerancia 0,01) ni órdenes con clientes inexistentes.

// Consulta 39: Descuento implícito y correlación (Pearson) con unidades
db.ordenes.aggregate([
  { $match: { estado: { $ne: 'Cancelada' } } },
  { $unwind: '$items' },
  limpiarPrecio,
  {
    $group: {
      _id: '$items.id_producto', unidades: { $sum: '$items.cantidad' },
      ingreso: { $sum: { $multiply: ['$items.cantidad', '$items.precio_unit'] } }
    }
  },
  { $lookup: { from: 'productos', localField: '_id', foreignField: '_id', as: 'p' } },
  { $unwind: '$p' },
  { $addFields: { base: aNumero('$p.precio_base'), precio_efectivo: { $divide: ['$ingreso', '$unidades'] } } },
  { $match: { base: { $gt: 0 } } },
  { $addFields: { descuento: { $divide: [{ $subtract: ['$base', '$precio_efectivo'] }, '$base'] } } },
  {
    $facet: {
      detalle: [
        { $project: { producto: '$p.nombre', base: 1, precio_efectivo: { $round: ['$precio_efectivo', 2] }, descuento: { $round: ['$descuento', 4] }, unidades: 1 } },
        { $sort: { descuento: -1 } }, { $limit: 20 }
      ],
      correlacion: [
        {
          $group: {
            _id: null, n: { $sum: 1 }, sx: { $sum: '$descuento' }, sy: { $sum: '$unidades' },
            sxy: { $sum: { $multiply: ['$descuento', '$unidades'] } },
            sxx: { $sum: { $multiply: ['$descuento', '$descuento'] } },
            syy: { $sum: { $multiply: ['$unidades', '$unidades'] } }
          }
        },
        {
          $project: {
            _id: 0, productos: '$n', descuento_promedio: { $divide: ['$sx', '$n'] },
            pearson: {
              $divide: [
                { $subtract: [{ $multiply: ['$n', '$sxy'] }, { $multiply: ['$sx', '$sy'] }] },
                {
                  $sqrt: {
                    $multiply: [
                      { $subtract: [{ $multiply: ['$n', '$sxx'] }, { $multiply: ['$sx', '$sx'] }] },
                      { $subtract: [{ $multiply: ['$n', '$syy'] }, { $multiply: ['$sy', '$sy'] }] }
                    ]
                  }
                }
              ]
            }
          }
        }
      ]
    }
  }
]);
// Interpretación: El descuento implícito promedio es casi nulo (0,019 %) y la correlación con las unidades es muy débil (r = 0,06). No hay evidencia de elasticidad.

// Consulta 40: Tabla analítica (ABT) por cliente
// Fecha de referencia: orden más reciente del dataset.
// Incluye clientes con al menos una orden. Gasto y ticket: solo órdenes válidas.
// churn_flag = 1 si no tiene compra válida en los últimos 180 días.
// Nota: en el modelo no usar variables que revelen la recencia (fuga de datos).
const fechaRef = db.ordenes.find({}, { fecha_orden: 1 }).sort({ fecha_orden: -1 }).limit(1).toArray()[0].fecha_orden;

db.ordenes.aggregate([
  { $addFields: { valida: { $ne: ['$estado', 'Cancelada'] } } },
  {
    $group: {
      _id: '$id_cliente',
      total_ordenes: { $sum: 1 },
      canceladas: { $sum: { $cond: ['$valida', 0, 1] } },
      gasto_total: { $sum: { $cond: ['$valida', '$total_orden', 0] } },
      ticket_promedio: { $avg: { $cond: ['$valida', '$total_orden', null] } },
      tiempo_entrega_promedio: { $avg: { $cond: [{ $and: ['$valida', { $gte: ['$tiempo_entrega_dias', 0] }] }, '$tiempo_entrega_dias', null] } },
      ultima_compra: { $max: { $cond: ['$valida', '$fecha_orden', null] } },
      canales: { $push: '$canal_venta' },
      productos: { $push: { $cond: ['$valida', '$items.id_producto', []] } }
    }
  },
  {
    $addFields: {
      productos_ids: { $reduce: { input: '$productos', initialValue: [], in: { $setUnion: ['$$value', '$$this'] } } },
      canal_preferido: {
        $first: {
          $sortArray: {
            input: {
              $map: {
                input: { $setUnion: ['$canales', []] }, as: 'c',
                in: { canal: '$$c', n: { $size: { $filter: { input: '$canales', as: 'x', cond: { $eq: ['$$x', '$$c'] } } } } }
              }
            },
            sortBy: { n: -1, canal: 1 }
          }
        }
      }
    }
  },
  { $lookup: { from: 'productos', localField: 'productos_ids', foreignField: '_id', as: 'prods' } },
  { $lookup: { from: 'clientes', localField: '_id', foreignField: '_id', as: 'c' } },
  { $unwind: '$c' },
  {
    $project: {
      segmento: '$c.segmento', pais: '$c.direccion.pais',
      antiguedad_dias: { $dateDiff: { startDate: '$c.fecha_registro', endDate: fechaRef, unit: 'day' } },
      total_ordenes: 1,
      tasa_cancelacion: { $round: [{ $divide: ['$canceladas', '$total_ordenes'] }, 4] },
      gasto_total: { $round: ['$gasto_total', 2] },
      ticket_promedio: { $round: ['$ticket_promedio', 2] },
      tiempo_entrega_promedio: { $round: ['$tiempo_entrega_promedio', 2] },
      categorias_distintas_compradas: { $size: { $setUnion: ['$prods.categoria', []] } },
      canal_preferido: '$canal_preferido.canal',
      churn_flag: {
        $cond: [{
          $or: [
            { $eq: [{ $ifNull: ['$ultima_compra', null] }, null] },
            { $gt: [{ $dateDiff: { startDate: '$ultima_compra', endDate: fechaRef, unit: 'day' } }, 180] }
          ]
        }, 1, 0]
      }
    }
  },
  { $sort: { _id: 1 } }
]);
// Interpretación: Tabla analítica de 299 clientes lista para modelar. Para predecir churn_flag se deben excluir variables que revelen la recencia.

