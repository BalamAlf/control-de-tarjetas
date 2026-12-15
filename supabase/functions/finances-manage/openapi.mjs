export default {
  "openapi": "3.1.0",
  "info": {
    "title": "Finanzas personales para asistentes",
    "version": "1.0.1",
    "description": "Consultar movimientos y modificar Finanzas personales. Registrar ahorro con POST /changes, action=upsert_entry, category=savings_deposit. Primero consultar GET /state para obtener revision. Los importes se expresan en centavos MXN."
  },
  "servers": [
    {
      "url": "https://outymkzrkgsrrsbyaasf.supabase.co/functions/v1/finances-manage/v1"
    }
  ],
  "paths": {
    "/connection": {
      "get": {
        "operationId": "financeManageConnection",
        "security": [
          {
            "FinanceManage": []
          }
        ],
        "responses": {
          "200": {
            "description": "Operación realizada"
          },
          "400": {
            "description": "Solicitud inválida"
          },
          "401": {
            "description": "Acceso no autorizado"
          },
          "403": {
            "description": "Solo movimientos personales"
          },
          "404": {
            "description": "Registro no encontrado"
          },
          "409": {
            "description": "Conflicto de revisión o de intención"
          },
          "413": {
            "description": "Cuerpo mayor a 16 KB"
          },
          "429": {
            "description": "Límite por minuto, cabecera Retry-After"
          },
          "500": {
            "description": "Consultar estado antes de reintentar"
          }
        }
      }
    },
    "/state": {
      "get": {
        "operationId": "financeManageState",
        "security": [
          {
            "FinanceManage": []
          }
        ],
        "responses": {
          "200": {
            "description": "Operación realizada"
          },
          "400": {
            "description": "Solicitud inválida"
          },
          "401": {
            "description": "Acceso no autorizado"
          },
          "403": {
            "description": "Solo movimientos personales"
          },
          "404": {
            "description": "Registro no encontrado"
          },
          "409": {
            "description": "Conflicto de revisión o de intención"
          },
          "413": {
            "description": "Cuerpo mayor a 16 KB"
          },
          "429": {
            "description": "Límite por minuto, cabecera Retry-After"
          },
          "500": {
            "description": "Consultar estado antes de reintentar"
          }
        },
        "description": "Devuelve revision, entries y debitAccounts. Usa la revisión vigente al preparar un cambio. Los movimientos descartados se identifican con deleted=true."
      }
    },
    "/changes": {
      "post": {
        "operationId": "changePersonalFinance",
        "security": [
          {
            "FinanceManage": []
          }
        ],
        "parameters": [
          {
            "in": "header",
            "name": "Idempotency-Key",
            "required": true,
            "schema": {
              "type": "string",
              "format": "uuid"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "oneOf": [
                  {
                    "type": "object",
                    "additionalProperties": false,
                    "required": [
                      "action",
                      "expectedRevision",
                      "entry"
                    ],
                    "properties": {
                      "action": {
                        "const": "upsert_entry"
                      },
                      "expectedRevision": {
                        "type": "integer",
                        "minimum": 1
                      },
                      "entry": {
                        "$ref": "#/components/schemas/Entry"
                      }
                    }
                  },
                  {
                    "type": "object",
                    "additionalProperties": false,
                    "required": [
                      "action",
                      "expectedRevision",
                      "account"
                    ],
                    "properties": {
                      "action": {
                        "const": "set_debit"
                      },
                      "expectedRevision": {
                        "type": "integer",
                        "minimum": 1
                      },
                      "account": {
                        "$ref": "#/components/schemas/Account"
                      }
                    }
                  },
                  {
                    "type": "object",
                    "additionalProperties": false,
                    "required": [
                      "action",
                      "expectedRevision",
                      "id"
                    ],
                    "properties": {
                      "action": {
                        "const": "discard_entry"
                      },
                      "expectedRevision": {
                        "type": "integer",
                        "minimum": 1
                      },
                      "id": {
                        "type": "string",
                        "pattern": "^[A-Za-z0-9_-]{1,100}$"
                      }
                    }
                  },
                  {
                    "type": "object",
                    "additionalProperties": false,
                    "required": [
                      "action",
                      "expectedRevision",
                      "id"
                    ],
                    "properties": {
                      "action": {
                        "const": "restore_entry"
                      },
                      "expectedRevision": {
                        "type": "integer",
                        "minimum": 1
                      },
                      "id": {
                        "type": "string",
                        "pattern": "^[A-Za-z0-9_-]{1,100}$"
                      }
                    }
                  }
                ]
              },
              "example": {
                "action": "upsert_entry",
                "expectedRevision": 7,
                "entry": {
                  "id": "ahorro-demo-001",
                  "type": "expense",
                  "description": "Depósito a ahorro",
                  "amountCents": 50000,
                  "date": "2026-12-14",
                  "status": "confirmed",
                  "scope": "personal",
                  "category": "savings_deposit",
                  "shareBps": 10000,
                  "contributor": "alonso",
                  "method": "transfer",
                  "deleted": false
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "Operación realizada",
            "content": {
              "application/json": {
                "example": {
                  "status": 200,
                  "revision": 8,
                  "id": "ahorro-demo-001",
                  "action": "upsert_entry"
                }
              }
            }
          },
          "400": {
            "description": "Solicitud inválida"
          },
          "401": {
            "description": "Acceso no autorizado"
          },
          "403": {
            "description": "Solo movimientos personales"
          },
          "404": {
            "description": "Registro no encontrado"
          },
          "409": {
            "description": "Conflicto de revisión o de intención"
          },
          "413": {
            "description": "Cuerpo mayor a 16 KB"
          },
          "429": {
            "description": "Límite por minuto, cabecera Retry-After"
          },
          "500": {
            "description": "Consultar estado antes de reintentar"
          }
        },
        "description": "Registra o modifica movimientos personales. Primero lee /state y envía su revision como expectedRevision. Para ahorro usa entry.type=expense y entry.category=savings_deposit. Genera un UUID en Idempotency-Key por intención y conserva cuerpo y UUID durante reintentos. confirmed solo para operaciones confirmadas por el usuario."
      }
    }
  },
  "components": {
    "securitySchemes": {
      "FinanceManage": {
        "type": "http",
        "scheme": "bearer",
        "description": "Token ctf_manage_ separado y revocable para Finanzas"
      }
    },
    "schemas": {
      "Entry": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "type",
          "description",
          "amountCents",
          "date",
          "status",
          "scope",
          "category",
          "shareBps",
          "contributor",
          "method",
          "deleted"
        ],
        "properties": {
          "id": {
            "type": "string",
            "pattern": "^[A-Za-z0-9_-]{1,100}$"
          },
          "type": {
            "enum": [
              "income",
              "expense"
            ]
          },
          "description": {
            "type": "string",
            "minLength": 1,
            "maxLength": 160
          },
          "amountCents": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10000000000
          },
          "date": {
            "type": "string",
            "format": "date"
          },
          "status": {
            "enum": [
              "confirmed",
              "planned"
            ]
          },
          "scope": {
            "const": "personal"
          },
          "category": {
            "enum": [
              "uncategorized",
              "housing",
              "groceries",
              "dining",
              "transport",
              "health",
              "subscriptions",
              "shopping",
              "other",
              "savings_opening",
              "savings_deposit",
              "savings_withdrawal",
              "emergency_opening",
              "emergency_deposit",
              "emergency_withdrawal"
            ]
          },
          "shareBps": {
            "const": 10000
          },
          "contributor": {
            "const": "alonso"
          },
          "method": {
            "enum": [
              "cash",
              "debit",
              "transfer"
            ]
          },
          "deleted": {
            "const": false
          }
        }
      },
      "Account": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "name",
          "balanceCents",
          "date"
        ],
        "properties": {
          "id": {
            "type": "string",
            "pattern": "^[A-Za-z0-9_-]{1,100}$"
          },
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 60
          },
          "balanceCents": {
            "type": "integer",
            "minimum": 0,
            "maximum": 10000000000
          },
          "date": {
            "type": "string",
            "format": "date"
          }
        }
      }
    }
  }
};
