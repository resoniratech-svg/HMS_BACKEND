import { z } from 'zod';

export const createItemSchema = z.object({
  itemType: z.enum(['store', 'drug']).default('store'),
  code: z.string().min(1).max(40),
  name: z.string().min(1).max(200),
  category: z.string().min(1).max(40),
  unit: z.string().min(1).max(20),
  pack: z.record(z.string(), z.unknown()).default({}),
  hsn: z.string().max(10).optional().nullable(),
  gstPercent: z.number().min(0).max(100).default(0),
  reorderLevel: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  maxStock: z.number().min(0).optional().nullable(),
  batchTracked: z.boolean().default(false),
  expiryTracked: z.boolean().default(false),
  attributes: z.record(z.string(), z.unknown()).default({}),
  status: z.enum(['active', 'inactive']).default('active'),
});

export const updateItemSchema = createItemSchema.partial();

export const queryItemsSchema = z.object({
  category: z.string().optional(),
  itemType: z.enum(['store', 'drug']).optional(),
  search: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  lowStock: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
});

export const createSupplierSchema = z.object({
  code: z.string().min(1).max(30),
  name: z.string().min(1).max(150),
  gstin: z.string().max(15).optional().nullable(),
  contact: z.record(z.string(), z.unknown()).default({}),
  attributes: z.record(z.string(), z.unknown()).default({}),
  status: z.enum(['active', 'inactive']).default('active'),
});

export const updateSupplierSchema = createSupplierSchema.partial();

export const querySuppliersSchema = z.object({
  search: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
});

export const createRequisitionSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  toLocationId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        qty: z.number().positive(),
        remarks: z.string().optional(),
      }),
    )
    .min(1, 'At least one line item is required'),
});

export const createPurchaseOrderSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  storeLocationId: z.string().uuid().optional().nullable(),
  partyId: z.string().uuid('Supplier party ID is required'),
  relatedDocId: z.string().uuid().optional().nullable(),
  deliveryDate: z.string().optional(),
  terms: z.string().optional(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        itemCode: z.string().optional(),
        itemName: z.string().optional(),
        qty: z.number().positive(),
        unit: z.string().optional(),
        rate: z.number().min(0),
        gstPercent: z.number().min(0).default(0),
        remarks: z.string().optional(),
      }),
    )
    .min(1, 'At least one line item is required'),
});

export const createGrnSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  partyId: z.string().uuid('Supplier ID is required'),
  toLocationId: z.string().uuid('Store location ID is required'),
  relatedDocId: z.string().uuid().optional().nullable(),
  supplierInvoice: z
    .object({
      invoiceNo: z.string().min(1),
      invoiceDate: z.string().optional(),
      invoiceAmount: z.number().optional(),
      fileUrl: z.string().optional(),
    })
    .optional()
    .nullable(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        qty: z.number().positive(),
        freeQty: z.number().min(0).default(0),
        rate: z.number().min(0).optional(),
        gstPercent: z.number().min(0).default(0),
        batchNo: z.string().optional().nullable(),
        expiryDate: z.string().optional().nullable(),
        remarks: z.string().optional(),
      }),
    )
    .min(1, 'At least one item line is required'),
});

export const createIssueSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  fromLocationId: z.string().uuid('Source store location ID is required'),
  toLocationId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  relatedDocId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().optional().nullable(),
        qty: z.number().positive(),
        remarks: z.string().optional(),
      }),
    )
    .min(1, 'At least one item line is required'),
});

export const createReturnSchema = z.object({
  returnType: z.enum(['return_to_store', 'return_to_supplier']),
  branchId: z.string().uuid().optional().nullable(),
  fromLocationId: z.string().uuid('Source location ID is required'),
  toLocationId: z.string().uuid().optional().nullable(),
  partyId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().optional().nullable(),
        qty: z.number().positive(),
        remarks: z.string().optional(),
      }),
    )
    .min(1, 'At least one item line is required'),
});

export const createAdjustmentSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  locationId: z.string().uuid('Location ID is required'),
  reason: z.string().min(1, 'Reason for adjustment is required'),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().optional().nullable(),
        expiryDate: z.string().optional().nullable(),
        adjustmentQty: z.number(), // positive or negative
        rate: z.number().min(0).optional(),
        reason: z.string().optional(),
      }),
    )
    .min(1, 'At least one adjustment line is required'),
});

export const createTransferSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  fromLocationId: z.string().uuid('Source location is required'),
  toLocationId: z.string().uuid('Destination location is required'),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().optional().nullable(),
        expiryDate: z.string().optional().nullable(),
        qty: z.number().positive(),
        remarks: z.string().optional(),
      }),
    )
    .min(1, 'At least one transfer line is required'),
});

export const createStockAuditSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  locationId: z.string().uuid('Location ID is required'),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        batchNo: z.string().optional().nullable(),
        systemQty: z.number().min(0),
        countedQty: z.number().min(0),
        reason: z.string().optional(),
      }),
    )
    .min(1, 'At least one audit line is required'),
});

export const queryStockDocumentsSchema = z.object({
  docType: z
    .enum([
      'requisition',
      'purchase_order',
      'grn',
      'issue',
      'return_to_store',
      'return_to_supplier',
      'adjustment',
      'transfer',
      'stock_audit',
    ])
    .optional(),
  status: z.string().optional(),
  partyId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
});

export const queryStockBalancesSchema = z.object({
  itemId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  batchNo: z.string().optional(),
  minQty: z.coerce.number().optional(),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
});
