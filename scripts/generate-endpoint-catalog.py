import yaml
import json
import re

with open('docs/openapi.yaml', 'r') as f:
    spec = yaml.safe_load(f)

with open('comprehensive_db_ids.json', 'r') as f:
    db = json.load(f)

paths = spec.get('paths', {})

# Real ID dictionary for substitutions
sample_patient = db['patients'][0] if db['patients'] else {'id': '006a6f2c-987e-4478-86fe-cbe1dcbaab54'}
sample_encounter = db['encounters'][0] if db['encounters'] else {'id': '02faf491-d1d2-41b0-be9f-02d7f59bff43'}
sample_bill = db['bills'][0] if db['bills'] else {'id': 'b1111111-1111-1111-1111-111111111111'}
sample_item = db['items'][0] if db['items'] else {'id': 'i1111111-1111-1111-1111-111111111111'}
sample_plan = db['plans'][0] if db['plans'] else {'id': 'p1111111-1111-1111-1111-111111111111'}
sample_hospital = db['primaryHospital']
sample_department = db['departments'][0] if db['departments'] else {'id': 'd1111111-1111-1111-1111-111111111111'}
sample_location = db['locations'][0] if db['locations'] else {'id': 'l1111111-1111-1111-1111-111111111111'}
sample_role = db['roles'][0] if db['roles'] else {'id': 'r1111111-1111-1111-1111-111111111111'}
sample_user = db['users'][0] if db['users'] else {'id': 'u1111111-1111-1111-1111-111111111111'}
sample_ticket = db['supportTickets'][0] if db['supportTickets'] else {'id': 't1111111-1111-1111-1111-111111111111'}

print(f"Loaded spec with {len(paths)} paths.")
print(f"Sample Hospital ID: {sample_hospital['id']}, Code: {sample_hospital['code']}")
print(f"Sample Patient ID: {sample_patient['id']}")
print(f"Sample Encounter ID: {sample_encounter['id']}")
