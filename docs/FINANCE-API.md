# API de Finanzas para asistentes

La consulta y la edición son conexiones REST independientes. Sirven para clientes que puedan enviar HTTPS y un Bearer, como Polilla o un cliente compatible. La integración concreta con Dot requiere verificar qué producto y mecanismo de conexión utiliza.

## Consulta del resumen

Base: `https://outymkzrkgsrrsbyaasf.supabase.co/functions/v1/finances-reader/v1`.

- GET /connection
- GET /summary?month=AAAA-MM
- GET /spending?month=AAAA-MM

Usa el acceso existente de solo lectura de Finanzas. Los importes son centavos enteros MXN. El contrato de consulta incluye cobertura parcial, saldos fechados y snapshotId. Para combinar resumen y categorías, verifica que snapshotId y month coincidan.

## Consultar movimientos y editar

Base: `https://outymkzrkgsrrsbyaasf.supabase.co/functions/v1/finances-manage/v1`.

Acceso exclusivo con prefijo ctf_manage_. Se emite uno por asistente, sin caducidad automática, revocable por identificador. Permisos: finances:state:read, finances:entries:write y finances:debit:write. El token anterior de lectura y los tokens de Tarjetas y Propuestas reciben 401.

### GET /connection

Responde HTTP 200 con status=200, environment=production, access=read_write, version=1 y scopes.

### GET /state

Devuelve revision, entries y debitAccounts. entries incluye ingresos personales, gastos y fondos registrados del titular y gastos compartidos con parte propia positiva. Los movimientos descartados incluyen deleted=true para recuperarlos por ID. La escritura se limita a movimientos personales de Alonso y saldos de débito. Los cargos de tarjeta se gestionan con la conexión de Tarjetas. El estado puede contener datos privados; cada asistente debe recibir su propio acceso.

### POST /changes

Cabeceras:
- Authorization: Bearer TOKEN
- Content-Type: application/json
- Idempotency-Key: UUID único para la intención, conservado durante todos sus reintentos.

Primero GET /state para obtener la revisión y el ID del movimiento. Cada cambio requiere expectedRevision. Un movimiento nuevo recibe un ID estable generado por el cliente. Reenviar exactamente el mismo cambio con la misma clave devuelve el resultado anterior. Si cambia el contenido, usar una intención nueva únicamente después de comprobar el estado.

Ejemplo ficticio de ingreso confirmado:

```json
{
  "action":"upsert_entry",
  "expectedRevision":7,
  "entry":{
    "id":"ingreso-ejemplo-001",
    "type":"income",
    "description":"Trabajo cobrado",
    "amountCents":120000,
    "date":"2026-12-14",
    "status":"confirmed",
    "scope":"personal",
    "category":"other",
    "shareBps":10000,
    "contributor":"alonso",
    "method":"transfer",
    "deleted":false
  }
}
```

upsert_entry crea un movimiento o reemplaza por completo el del mismo ID. Para corregir un importe, leer primero el movimiento, conservar sus demás campos y enviar el objeto completo con la revisión vigente. type permite income y expense. status permite confirmed y planned. method permite cash, debit y transfer. Los gastos normales usan uncategorized, housing, groceries, dining, transport, health, subscriptions, shopping u other.

Ahorro y emergencia se registran como type=expense, scope=personal y contributor=alonso. Categorías: savings_opening, savings_deposit, savings_withdrawal, emergency_opening, emergency_deposit, emergency_withdrawal. Las reservas iniciales quedan fuera de los traspasos netos del mes. El importe siempre es positivo y el tipo de movimiento determina si suma o resta del fondo.

Ejemplo ficticio de actualizar un saldo disponible:

```json
{"action":"set_debit","expectedRevision":8,"account":{"id":"debito-ejemplo","name":"Débito principal","balanceCents":750100,"date":"2026-12-14"}}
```

set_debit fija el saldo disponible de esa cuenta, incluyendo cero. La fecha es la de consulta del saldo. El saldo se actualiza a mano, excluyendo el dinero apartado en reservas si sigue dentro de la misma cuenta.

Descartar y recuperar:
```json
{"action":"discard_entry","expectedRevision":9,"id":"ingreso-ejemplo-001"}
```
```json
{"action":"restore_entry","expectedRevision":10,"id":"ingreso-ejemplo-001"}
```

Respuesta:
```json
{"status":200,"revision":11,"id":"ingreso-ejemplo-001","action":"restore_entry"}
```

## Conflictos y límites

30 solicitudes por minuto por acceso. El límite 429 incluye la cabecera Retry-After con segundos. Los errores llevan error.code y error.message.

- 400 invalid_item/invalid_request: revisar campos.
- 400 invalid_intent: falta un UUID válido en Idempotency-Key.
- 401 unauthorized: acceso ausente, incorrecto o revocado.
- 403 personal_only: el movimiento corresponde a un ámbito compartido o aportación.
- 404 entry_not_found/finances_not_found: registro inexistente.
- 409 revision_conflict: consultar state de nuevo y revisar el cambio con la información actual.
- 409 idempotency_conflict: la clave ya pertenece a otro contenido.
- 413 body_too_large: máximo 16 KB.
- 415 invalid_content_type: usar JSON.
- 500 internal_error: consultar el estado y reintentar conservando Idempotency-Key y cuerpo. Una respuesta interrumpida puede corresponder a un cambio guardado.

## Conectar y revocar

El archivo local Emitir-acceso-Finanzas.sql crea el token desde SQL Editor en producción. Cambiar la etiqueta para distinguir Polilla y Dot. Pegar solo token en el formulario seguro. Conservar credentialId para revocarlo con ct_finances_revoke_manage. Consultar el listado administrativo en el mismo archivo. Cada app conserva su propia credencial.

## Corregir un calendario MSI

En Compras o en el detalle de un pago, abrir Recorrer MSI, elegir Primer mes correcto de pago y revisar el intervalo antes de Guardar. Se recalcula el calendario completo con las cuotas originales. Los ajustes mensuales de esa compra se desplazan el mismo número de meses. Las compras importadas pasan a calendario explícito con cuotas contadas desde el primer mes elegido. La función comprueba que la compra siga igual antes de escribir. El estado pagada/pendiente de cada tarjeta pertenece al mes y se administra desde Tarjetas.

La API se activa en Supabase. El botón Recorrer MSI requiere publicar el ZIP de frontend actualizado en Netlify.


## Encontrar la escritura desde un asistente

La propia API publica GET /docs y GET /openapi.json, además de una descripción en su URL base. Estos recursos describen las rutas y contienen ejemplos ficticios. La lectura de movimientos y la escritura requieren el Bearer de Finanzas — Edición.

Para registrar ahorro, usar POST /changes con action=upsert_entry, entry.type=expense y entry.category=savings_deposit. amountCents lleva el importe en centavos. Leer GET /state antes para obtener revision, que se envía como expectedRevision. Las llamadas desde navegador pueden usar OPTIONS; la API admite Authorization, Content-Type e Idempotency-Key.
