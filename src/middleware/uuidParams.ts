import { Router } from 'express';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Path IDs are UUIDs (spec 1.4). A malformed one is simply "not found" — without this the
// database rejects it and the client gets a 500.
export function uuidParams(router: Router, ...names: string[]): void {
  for (const name of names) {
    router.param(name, (_req, res, next, value: string) => {
      if (UUID.test(value)) { next(); return; }
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Not found' });
    });
  }
}
