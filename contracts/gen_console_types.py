"""Generate the shared console payload types."""

import argparse
import json
from pathlib import Path


HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'console.openapi.json'
TARGET = HERE.parent / 'ritel-console/src/api/admin/console.generated.ts'
SCALARS = {'boolean': 'boolean', 'integer': 'number', 'number': 'number', 'string': 'string'}
REFERENCES = {f'#/components/schemas/{name}': name
              for name in ('RealtimeMetricStatus', 'RealtimeAvailability')}


def schema_name(body):
    ref = body['content']['application/json']['schema']['$ref']
    return ref.removeprefix('#/components/schemas/')


def render(document):
    schemas = document['components']['schemas']
    settings = document['paths']['/api/v1/admin/settings']
    realtime = document['paths']['/api/v1/admin/dashboard/realtime']

    def response_data(operation):
        envelope = schemas[schema_name(operation['responses']['200'])]
        return envelope['properties']['data']['$ref'].removeprefix('#/components/schemas/')

    retail = schema_name(settings['put']['requestBody'])
    if any(response_data(settings[method]) != retail for method in ('get', 'put')):
        raise ValueError('Settings read and write types diverged. Review both console interfaces.')

    cancel = response_data(document['paths']['/api/v1/payment/orders/{id}/cancel']['post'])
    if response_data(document['paths']['/api/v1/admin/payment/orders/{id}/cancel']['post']) != cancel:
        raise ValueError('User and admin cancellation results diverged')

    refund = document['paths']['/api/v1/admin/payment/orders/{id}/refund']['post']
    status = schemas['RealtimeMetricStatus']
    if status['type'] != 'string' or not status['enum'] or not all(isinstance(v, str) for v in status['enum']):
        raise ValueError('Expected a string enum for RealtimeMetricStatus')
    values = ' | '.join(json.dumps(value) for value in status['enum'])
    lines = [
        '// Generated from contracts/console.openapi.json by contracts/gen_console_types.py. Do not edit.',
        '',
        f'export type RealtimeMetricStatus = {values}',
    ]
    for name in (retail, 'RealtimeAvailability', response_data(realtime['get']), cancel,
                 'OrderReviewFlags', schema_name(refund['requestBody']), response_data(refund),
                 'PriorityScopeFields', 'ProviderMember', 'ProviderAccountResult', 'SupplierInvite', 'SupplierImportResult',
                 'DfyCheckoutRequest', 'DfyCheckoutLaunch', 'DfyProviderConfig'):
        schema = schemas[name]
        fields = schema['properties']
        required = set(schema.get('required', []))
        if schema['type'] != 'object' or not fields or required - fields.keys():
            raise ValueError(f'Invalid object schema: {name}')
        lines.extend(['', f'export interface {name} {{'])
        for key, field in fields.items():
            optional = '' if key in required else '?'
            kind = REFERENCES[field['$ref']] if '$ref' in field else SCALARS[field['type']]
            if 'enum' in field:
                kind = ' | '.join(json.dumps(value) for value in field['enum'])
            lines.append(f'  {key}{optional}: {kind}')
        lines.append('}')
    failover = document['paths']['/api/v1/admin/settings/request-failover']
    patch = schema_name(failover['put']['requestBody'])
    current = response_data(failover['get'])
    if response_data(failover['put']) != current or schemas[current]['$ref'] != f'#/components/schemas/{patch}':
        raise ValueError('Request failover must return the complete settings after a write')
    if set(schemas[current]['required']) != set(schemas[patch]['properties']):
        raise ValueError('Request failover readback must include every editable field')
    lines.extend(['', f'export interface {current} {{'])
    for key, field in schemas[patch]['properties'].items():
        lines.append(f"  {key}: {SCALARS[field['type']]}")
    lines.extend(['}', '', f'export type {patch} = Partial<{current}>'])
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Fail on missing or stale types without writing')
    args = parser.parse_args()
    document = json.loads(SOURCE.read_text(encoding='utf-8'))
    expected = render(document).encode('utf-8')
    if args.check:
        if not TARGET.is_file() or TARGET.read_bytes() != expected:
            raise SystemExit(f'{TARGET.name} is missing or stale. Run python3 contracts/gen_console_types.py')
    else:
        TARGET.write_bytes(expected)


if __name__ == '__main__':
    main()
