import { z } from 'zod';

export const DEVICE_TYPES = [
  'desktop',
  'laptop',
  'tablet',
  'phone',
  'label_printer',
  'wristband_printer',
  'receipt_printer',
  'laser_printer',
  'barcode_scanner',
  'queue_screen',
  'attendance_machine',
  'interface_bridge',
  'image_server_link',
  'network_device',
  'other',
] as const;

export const DEVICE_STATUSES = [
  'working',
  'down',
  'in_repair',
  'spare',
  'lost',
  'retired',
] as const;

export const CreateDeviceSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    let devType = val.device_type ?? val.deviceType;
    if (typeof devType === 'string') {
      devType = devType.toLowerCase().trim();
      if (devType === 'workstation' || devType === 'computer' || devType === 'pc') devType = 'desktop';
    }
    let st = val.status;
    if (typeof st === 'string') {
      st = st.toLowerCase().trim();
      if (st === 'in_stock' || st === 'available' || st === 'stock') st = 'spare';
      if (st === 'in_use' || st === 'active') st = 'working';
    }
    const caps = { ...(val.capabilities || {}) };
    if (val.ipAddress && !caps.ipAddress) caps.ipAddress = val.ipAddress;
    if (val.macAddress && !caps.macAddress) caps.macAddress = val.macAddress;
    if (val.notes && !caps.notes) caps.notes = val.notes;

    return {
      ...val,
      asset_tag: val.asset_tag ?? val.assetTag,
      device_type: devType,
      name: val.name,
      make: val.make ?? val.brand,
      model: val.model,
      serial_no: val.serial_no ?? val.serialNumber,
      status: st ?? 'working',
      location_id: val.location_id ?? val.locationId ?? null,
      branch_id: val.branch_id ?? val.branchId ?? null,
      issued_to: val.issued_to ?? val.issuedTo ?? val.assignedTo ?? null,
      capabilities: caps,
    };
  }
  return val;
}, z.object({
  asset_tag: z.string().min(1).max(30),
  device_type: z.enum(DEVICE_TYPES),
  make: z.string().max(60).optional(),
  model: z.string().max(80).optional(),
  serial_no: z.string().max(80).optional(),
  name: z.string().min(1).max(80),
  location_id: z.string().uuid().optional().nullable(),
  branch_id: z.string().uuid().optional().nullable(),
  issued_to: z.string().uuid().optional().nullable(),
  status: z.enum(DEVICE_STATUSES).default('working'),
  status_reason: z.string().optional().nullable(),
  capabilities: z.record(z.string(), z.unknown()).default({}),
  interface_code: z.string().max(40).optional().nullable(),
  warranty: z.record(z.string(), z.unknown()).default({}),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
}));

export const UpdateDeviceSchema = z.object({
  make: z.string().max(60).optional(),
  model: z.string().max(80).optional(),
  serial_no: z.string().max(80).optional(),
  name: z.string().min(1).max(80).optional(),
  capabilities: z.record(z.string(), z.unknown()).optional(),
  interface_code: z.string().max(40).optional().nullable(),
  warranty: z.record(z.string(), z.unknown()).optional(),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const MoveDeviceSchema = z.object({
  locationId: z.string().uuid(),
  reason: z.string().max(300).optional(),
});

export const IssueDeviceSchema = z.object({
  employeeId: z.string().uuid(),
  notes: z.string().max(300).optional(),
});

export const ReturnDeviceSchema = z.object({
  condition: z.string().max(300).optional(),
  status: z.enum(['working', 'spare']).default('spare'),
});

export const ChangeDeviceStatusSchema = z.object({
  status: z.enum(['working', 'down', 'spare', 'lost']),
  reason: z.string().min(1, 'Reason is mandatory for status change'),
  createIncident: z.boolean().default(false),
});

export const SendToRepairSchema = z.object({
  vendor: z.string().min(1).max(100),
  reason: z.string().min(1),
  expectedBack: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  note: z.string().max(300).optional(),
});

export const ReturnFromRepairSchema = z.object({
  note: z.string().max(300).optional(),
  status: z.enum(['working', 'spare']).default('working'),
});

export const RetireDeviceSchema = z.object({
  reason: z.string().min(1, 'Reason is mandatory to retire a device'),
});

export const FilterDevicesSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    let t = val.type;
    if (typeof t === 'string') {
      t = t.toLowerCase().trim();
      if (t === 'workstation' || t === 'computer' || t === 'pc') t = 'desktop';
    }
    let s = val.status;
    if (typeof s === 'string') {
      s = s.toLowerCase().trim();
      if (s === 'in_stock' || s === 'available' || s === 'stock') s = 'spare';
      if (s === 'in_use' || s === 'active') s = 'working';
    }
    return {
      ...val,
      type: t,
      status: s,
      q: val.q ?? val.search,
    };
  }
  return val;
}, z.object({
  type: z.enum(DEVICE_TYPES).optional(),
  status: z.enum(DEVICE_STATUSES).optional(),
  location: z.string().uuid().optional(),
  branch: z.string().uuid().optional(),
  issuedTo: z.string().uuid().optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
}));

export type CreateDeviceInput = z.infer<typeof CreateDeviceSchema>;
export type UpdateDeviceInput = z.infer<typeof UpdateDeviceSchema>;
export type MoveDeviceInput = z.infer<typeof MoveDeviceSchema>;
export type IssueDeviceInput = z.infer<typeof IssueDeviceSchema>;
export type ReturnDeviceInput = z.infer<typeof ReturnDeviceSchema>;
export type ChangeDeviceStatusInput = z.infer<typeof ChangeDeviceStatusSchema>;
export type SendToRepairInput = z.infer<typeof SendToRepairSchema>;
export type ReturnFromRepairInput = z.infer<typeof ReturnFromRepairSchema>;
export type RetireDeviceInput = z.infer<typeof RetireDeviceSchema>;
export type FilterDevicesInput = z.infer<typeof FilterDevicesSchema>;
