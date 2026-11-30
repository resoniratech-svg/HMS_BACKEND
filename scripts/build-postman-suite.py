import json
import yaml
import re
import os

with open('docs/openapi.yaml', 'r') as f:
    spec = yaml.safe_load(f)

with open('comprehensive_db_ids.json', 'r') as f:
    db = json.load(f)

paths = spec.get('paths', {})

# Real ID references
h_id = db['primaryHospital']['id']
h_code = db['primaryHospital']['code']
p_id = db['patients'][0]['id'] if db['patients'] else "006a6f2c-987e-4478-86fe-cbe1dcbaab54"
enc_id = db['encounters'][0]['id'] if db['encounters'] else "035f99f9-0e10-4f34-a432-2d66c10f4000"
bill_id = db['bills'][0]['id'] if db['bills'] else "b1111111-1111-1111-1111-111111111111"
item_id = db['items'][0]['id'] if db['items'] else "i1111111-1111-1111-1111-111111111111"
plan_id = db['plans'][0]['id'] if db['plans'] else "p1111111-1111-1111-1111-111111111111"
dept_id = db['departments'][0]['id'] if db['departments'] else "d1111111-1111-1111-1111-111111111111"
loc_id = db['locations'][0]['id'] if db['locations'] else "l1111111-1111-1111-1111-111111111111"
role_id = db['roles'][0]['id'] if db['roles'] else "r1111111-1111-1111-1111-111111111111"
user_id = db['users'][0]['id'] if db['users'] else "u1111111-1111-1111-1111-111111111111"
emp_id = db['employees'][0]['id'] if db['employees'] else "e1111111-1111-1111-1111-111111111111"
dev_id = db['devices'][0]['id'] if db['devices'] else "dev1111-1111-1111-1111-111111111111"
shift_id = db['modShifts'][0]['id'] if db['modShifts'] else "shift11-1111-1111-1111-111111111111"
party_id = db['parties'][0]['id'] if db['parties'] else "party11-1111-1111-1111-111111111111"
tpl_id = db['templates'][0]['id'] if db['templates'] else "tpl1111-1111-1111-1111-111111111111"
ticket_id = db['supportTickets'][0]['id'] if db['supportTickets'] else "t1111111-1111-1111-1111-111111111111"

def resolve_url(path_str):
    # Base url is http://localhost:3000
    # Paths in openapi.yaml either start with / or need prefix
    url = path_str
    # Replace path params with real IDs
    url = url.replace('{hospitalId}', h_id)
    url = url.replace('{hospitalCode}', h_code)
    url = url.replace('{patientId}', p_id)
    url = url.replace('{encounterId}', enc_id)
    url = url.replace('{billId}', bill_id)
    url = url.replace('{itemId}', item_id)
    url = url.replace('{planId}', plan_id)
    url = url.replace('{departmentId}', dept_id)
    url = url.replace('{locationId}', loc_id)
    url = url.replace('{roleId}', role_id)
    url = url.replace('{userId}', user_id)
    url = url.replace('{employeeId}', emp_id)
    url = url.replace('{deviceId}', dev_id)
    url = url.replace('{shiftId}', shift_id)
    url = url.replace('{partyId}', party_id)
    url = url.replace('{templateId}', tpl_id)
    url = url.replace('{ticketId}', ticket_id)
    
    # Generic {id} depending on route context
    if '{id}' in url:
        if 'patients' in url:
            url = url.replace('{id}', p_id)
        elif 'encounters' in url or 'appointments' in url:
            url = url.replace('{id}', enc_id)
        elif 'bills' in url:
            url = url.replace('{id}', bill_id)
        elif 'items' in url or 'medicines' in url:
            url = url.replace('{id}', item_id)
        elif 'plans' in url:
            url = url.replace('{id}', plan_id)
        elif 'hospitals' in url:
            url = url.replace('{id}', h_id)
        elif 'departments' in url:
            url = url.replace('{id}', dept_id)
        elif 'locations' in url:
            url = url.replace('{id}', loc_id)
        elif 'users' in url:
            url = url.replace('{id}', user_id)
        elif 'employees' in url:
            url = url.replace('{id}', emp_id)
        elif 'devices' in url:
            url = url.replace('{id}', dev_id)
        elif 'shifts' in url or 'mod' in url:
            url = url.replace('{id}', shift_id)
        elif 'parties' in url:
            url = url.replace('{id}', party_id)
        elif 'tickets' in url:
            url = url.replace('{id}', ticket_id)
        elif 'templates' in url:
            url = url.replace('{id}', tpl_id)
        else:
            url = url.replace('{id}', h_id)
    
    # Prefix base url
    if not url.startswith('http'):
        url = 'http://localhost:3000' + url
    return url

print("URL resolver configured successfully.")
