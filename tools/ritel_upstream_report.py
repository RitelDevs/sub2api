#!/usr/bin/env python3
"""比较两个本地提交，生成 Ranxi 控制台适配审查线索。"""
import argparse
from collections import Counter, defaultdict
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]
LEVELS = ('P0', 'P1', 'P2', '可忽略')
NOTICE = ('按提交间的净差异启发式分级，优先级仅表示审查顺序，不能证明功能等价。'
          '符号按文件比较，改名按删除和新增列出。字段方向为推断，路由可能仅含组内路径。'
          '请人工复核动态调用、跨行声明、权限及实际装配。')
# The first matching concern at the highest urgency sets the file priority.
REVIEW = {
    '删除': ('P0', '在 BASE 查旧调用方，确认替代路径、兼容期及数据保留。'),
    '迁移': ('P0', '核对迁移顺序、存量数据、默认值与新旧版本兼容性。'),
    '权限': ('P0', '核对服务端鉴权、角色隔离、二次验证及前端入口，分别验证允许和拒绝。'),
    '移除线索': ('P0', '检查旧客户端、请求载荷与响应消费者，确认是否改名或迁移。'),
    '类型变化': ('P0', '确认普通文件、链接或子模块切换后的引用目标。'),
    'API 路由': ('P1', '追踪父路由组、中间件、处理器和依赖装配，对照控制台调用。'),
    '控制台请求': ('P1', '核对请求方法、参数、错误处理和重试行为。'),
    '请求字段': ('P1', '核对提交载荷、校验和省略字段的行为。'),
    '响应字段': ('P1', '核对接收类型、展示和缺失值兼容。'),
    '契约字段': ('P1', '确认字段读写方向、类型、可空性和默认值。'),
    '开关': ('P1', '核对默认值、公开配置、保存回读及关闭状态。'),
    '前端路由': ('P1', '核对深链接、导航、重定向与路由守卫。'),
    '页面': ('P1', '在 ritel-console 找到对应用户操作，复核入口、读写和失败恢复。'),
    '装配': ('P1', '沿构造和注册路径确认可选服务在实际配置下可用。'),
    '组件': ('P2', '检查共用组件的调用方、交互和多语言文案。'),
    '其他': ('P2', '按路径复查未提取到的行为、依赖和部署变动。'),
    '辅助材料': ('可忽略', '测试、文档和生成物可按需查阅，涉及契约时保留为验收依据。'),
}
UI_TYPES = ('frontend/src/api/', 'frontend/src/types/', 'frontend/src/types.ts')
UI_ROUTES = ('frontend/src/router/', 'frontend/src/router.ts', 'frontend/src/routes/')


def git(*args, data=None):
    env = dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_NO_LAZY_FETCH='1',
               GIT_ALLOW_PROTOCOL='', GIT_NO_REPLACE_OBJECTS='1')
    return subprocess.run(['git', *args], cwd=ROOT, env=env, input=data,
                          capture_output=True, check=True).stdout


def resolve(ref):
    if not ref or ref.startswith('-'):
        raise ValueError('invalid revision')
    oid = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').strip()
    if not re.fullmatch(rb'[0-9a-f]{40}(?:[0-9a-f]{24})?', oid):
        raise ValueError('invalid commit')
    return oid.decode('ascii')


def auxiliary(path):
    return (path.startswith(('docs/', '.github/scripts/')) or '/__tests__/' in path
            or path.endswith(('_test.go', '.spec.ts', '.test.ts', '.spec.js', '.test.js', '_gen.go'))
            or path.startswith('backend/ent/') and not path.startswith('backend/ent/schema/'))


def read_blobs(ids):
    if not ids:
        return {}
    stream = io.BytesIO(git('cat-file', '--batch', data=b'\n'.join(ids) + b'\n'))
    blobs = {}
    for oid in ids:
        actual, kind, size = stream.readline().split()
        body = stream.read(int(size))
        if actual != oid or kind != b'blob' or stream.read(1) != b'\n':
            raise ValueError('invalid blob')
        if b'\0' not in body:
            blobs[oid] = body.decode('utf-8', 'replace')
    return blobs


def changes(base, target):
    # Raw NUL-delimited paths survive spaces, tabs and non-ASCII file names. Read
    # only the changed regular source blobs. Never consult the checkout for code.
    raw = git('diff', '--raw', '-z', '--no-abbrev', '--no-renames', '--no-ext-diff',
              '--no-textconv', '--ignore-submodules=none', base, target, '--')
    records = iter(raw.split(b'\0')[:-1])
    files = []
    for meta in records:
        old_mode, new_mode, old, new, status = meta[1:].split()
        path = next(records).decode('utf-8', 'backslashreplace')
        scan = not auxiliary(path) and (path.endswith(('.go', 'route-policy.tsv')) or
                                        path.startswith('frontend/src/') and '/i18n/' not in path
                                        and path.endswith(('.ts', '.js', '.vue', '.tsx')))
        files.append((path, status.decode(), old if scan and old_mode.startswith(b'100') else None,
                      new if scan and new_mode.startswith(b'100') else None))
    for start in range(0, len(files), 128):
        batch = files[start:start + 128]
        blobs = read_blobs(dict.fromkeys(oid for entry in batch for oid in entry[2:] if oid))
        for path, status, old, new in batch:
            yield path, status, blobs.get(old, ''), blobs.get(new, '')


IDENT = r'[a-zA-Z_][a-zA-Z_0-9]{0,79}'
METHOD = r'GET|PUT|POST|PATCH|DELETE|HEAD|OPTIONS|Any'
GROUP = re.compile(r'\b(\w+)\s*:?=\s*(\w+)\.Group\(\s*["`]([^"`]*)["`]')
ROUTE = re.compile(rf'\b(\w+)\.({METHOD})\(\s*(?:["`]([^"`]*)["`])?')
CLIENT = re.compile(r'\b(?:apiClient|api|axios|client|http)\.(get|post|put|delete|patch|head|options)'
                    r'(?:<([^()]*)>)?\(\s*(?:[\'"`]([^\'"`]*)[\'"`]|(\w+))?', re.I)
PATH_CONST = re.compile(rf'''const\s+({IDENT})\s*=\s*['"](/[^'"\s]*)['"]\s*;?$''')
PAGE_PATH = re.compile(r'(?:^|[,{])\s*path\s*:\s*[\'"`]([^\'"`]*)[\'"`]')
GO_TAG = re.compile(rf'\b(json|form|uri|query):"({IDENT})[,"]')
GO_STRUCT = re.compile(rf'(?:type|var)\s+({IDENT})\s+struct\s*{{')
TS_TYPE = re.compile(rf'(?:export\s+)?(?:interface|type)\s+({IDENT})\b')
TS_FIELD = re.compile(rf'(?:^|[{{;,])\s*(?:readonly\s+)?[\'"]?({IDENT})[\'"]?\??\s*:')
AUTH = re.compile(r'\b(?:requires[A-Z]\w*|Require(?:Admin|Role|Permission|Auth)\w*|canManage\w*|'
                  r'[Ii]sAdmin|[Ii]sObserver|supplier_id|SupplierID|Scope(?=\()|stepUp|AdminOnly|'
                  r'\w*(?:(?<!O)Auth|Permission|Role|Guard)|auth(?=[,)])|permissions?|roles?(?!\s*=(?!=))|'
                  r'StatusForbidden|StatusUnauthorized|AbortWith\w+(?=\(\s*(?:c,\s*)?40[13]))\b')
FLAG = re.compile(r'\b(?:SettingKey\w+|\w*Enabled|\w+_enabled|enabled|enable_\w+|featureFlags?|'
                  r'\w*FeatureFlag\w*|hide_in_sidebar|sidebar_hidden_menu_items|SidebarHiddenMenuItems)\b')
LITERALS = re.compile(r'''"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|//.*''')
REQUEST_TYPES = ('Request', 'Payload', 'Params', 'Query', 'Input')


def route_path(value):
    # No hosts, query values, interpolation bodies or opaque IDs in reports.
    if value is None or value.startswith('//'):
        return '[动态路径]'
    value = re.sub(r'\$\{[^}]*\}', ':param', value)
    value = re.split(r'\?(?!$)|#', value)[0]
    if not re.fullmatch(r'(?:/[a-zA-Z0-9_.*:?-]{0,48})*', value):
        return '[动态路径]'
    return re.sub(r'(?<=/)(?:\d+|[a-fA-F0-9-]{16,}|[\w-]{32,}|(?:sk-|ghp_)[\w-]+)(?=/|$)', ':id', value)


def go_line(path, line, scope, groups, mark):
    if line.startswith('func '):
        groups.clear()
    group = GROUP.search(line) if '.Group(' in line else None
    if group:
        alias, parent, prefix = group.groups()
        groups[alias] = groups.get(parent, '') + route_path(prefix)
        mark('API 路由', 'Group ' + groups[alias])
    for receiver, method, suffix in (m.groups() for m in ROUTE.finditer(line)):
        mark('API 路由', method + ' ' + groups.get(receiver, '') + route_path(suffix))
    for tag, field in GO_TAG.findall(line):
        if tag != 'json' or 'binding:"' in line or scope in ('req', 'input', 'in') or scope.endswith(REQUEST_TYPES):
            kind = '请求字段'
        elif '/dto/' in path or scope.endswith(('Response', 'Result', 'Output')):
            kind = '响应字段'
        else:
            kind = '契约字段'
        mark(kind, f'{scope}.{field}' if scope else field)
        if FLAG.fullmatch(field):
            mark('开关', field)
    for field in re.findall(rf'\b\w+\.(?:Query|DefaultQuery|GetQuery|PostForm|Param)\("({IDENT})"', line):
        mark('请求字段', field)
    if 'gin.H{' in line or ('map[string]any{' in line and ('.JSON(' in line or 'response.' in line)):
        for key in re.findall(rf'"({IDENT})"\s*:', line):
            mark('响应字段', key)


def ui_line(path, line, scope, paths, mark):
    if path.startswith(UI_ROUTES):
        match = PAGE_PATH.search(line)
        if match:
            mark('前端路由', route_path(match[1]))
    if scope:
        kind = '请求字段' if scope.endswith(REQUEST_TYPES) else '响应字段'
        for match in TS_FIELD.finditer(line):
            field = re.split('[;,}]', line[match.start(1):], maxsplit=1)[0]
            mark(kind, f'{scope}.{match[1]}', re.sub(r'\s+', '', field))
    constant = PATH_CONST.match(line)
    if constant:
        paths[constant[1]] = constant[2]
    for call in CLIENT.finditer(line):
        method, result, literal, variable = call.groups()
        endpoint = literal if literal is not None else paths.get(variable)
        if endpoint and endpoint.startswith('${'):
            prefix, _, suffix = endpoint[2:].partition('}')
            endpoint = paths.get(prefix, '[动态路径]') + suffix
        mark('控制台请求', method.upper() + ' ' + route_path(endpoint))
        for key in TS_FIELD.findall(result or ''):
            mark('响应字段', key)
        # Only inspect the argument list following the URL, not the return type.
        arguments = line[call.end():].partition(')')[0]
        for key in TS_FIELD.findall(LITERALS.sub(' ', arguments)):
            if key not in ('headers', 'timeout', 'signal', 'params'):
                mark('请求字段', key)
    if '/api/' in path and line.startswith('...'):
        for key in TS_FIELD.findall(LITERALS.sub(' ', line)):
            mark('请求字段', key)
    for key in re.findall(rf'\.data\??\.({IDENT})\b', line):
        mark('响应字段', key)


def symbols(path, text):
    """Source signatures stay in memory for matching, never in the report."""
    found = defaultdict(list)
    go = path.endswith('.go')
    ui = path.startswith('frontend/src/')
    declaration = GO_STRUCT if go else TS_TYPE if path.startswith(UI_TYPES) else None
    paths, scope = {}, ''
    for number, original in enumerate(text.split('\n'), 1):
        line = original.strip()
        if not line or line.startswith(('//', '/*', '* ', '<!--')):
            continue

        def mark(kind, name, signature=line):
            found[kind, name].append((number, signature))

        if path.endswith('route-policy.tsv'):
            parts = line.split('\t')
            if len(parts) >= 2 and re.fullmatch(METHOD, parts[0]):
                mark('权限', parts[0] + ' ' + route_path(parts[1]))
            continue
        decl = declaration.match(line) if declaration else None
        if decl:
            scope = decl[1] if '{' in line else ''
            if not scope:
                mark('契约字段', decl[1])
        if go:
            go_line(path, line, scope, paths, mark)
        elif ui:
            ui_line(path, line, scope, paths, mark)
        if line.startswith('}') or (decl and line.endswith('}')):
            scope = ''
        if go or (ui and '/i18n/' not in path):
            # Ignore literal values, including credentials and free-form messages.
            code = LITERALS.sub(' ', line)
            for kind, pattern in (('权限', AUTH), ('开关', FLAG)):
                for name in set(pattern.findall(code)):
                    if re.fullmatch(IDENT, name):
                        mark(kind, name)
    return found


def evidence(path, before, after):
    old, new = symbols(path, before), symbols(path, after)
    for kind, name in sorted(old.keys() | new.keys()):
        left, right = old[kind, name], new[kind, name]
        # Skip unchanged occurrences even if the entire block moved.
        same = Counter(line for _, line in left) & Counter(line for _, line in right)

        def first_change(entries):
            skip = same.copy()
            for number, line in entries:
                if not skip[line]:
                    return number
                skip[line] -= 1
            return None

        a, b = first_change(left), first_change(right)
        if a or b:
            yield {'kind': kind, 'name': name, 'change': 'M' if left and right else 'A' if right else 'D',
                   'base_line': a, 'target_line': b}


def finding(path, status, before, after):
    clues = list(evidence(path, before, after))
    kinds = {item['kind'] for item in clues}
    if status == 'D':
        kinds.add('删除')
    if status == 'T':
        kinds.add('类型变化')
    if path.startswith('backend/migrations/'):
        kinds.add('迁移')
    elif auxiliary(path):
        kinds.add('辅助材料')
    elif path.startswith('frontend/src/views/'):
        kinds.add('页面')
    elif path.startswith('frontend/src/components/'):
        kinds.add('组件')
    elif path.startswith(UI_ROUTES):
        kinds.add('前端路由')
    elif path.startswith(UI_TYPES + ('backend/internal/handler/dto/',)) and not kinds:
        kinds.add('契约字段')
    elif path.endswith(('route-policy.tsv', '/jwt_auth.go', '/api_key_auth.go', '/admin_auth.go', '/auth.go')):
        kinds.add('权限')
    elif path.startswith('backend/internal/server/routes/') and path.endswith('.go'):
        kinds.add('API 路由')
    elif path.endswith(('/wire.go', '/router.go', '/handler.go')):
        kinds.add('装配')
    if any(c['change'] == 'D' and c['kind'] in ('API 路由', '请求字段', '响应字段', '契约字段', '前端路由') for c in clues):
        kinds.add('移除线索')
    categories = [key for key in REVIEW if key in kinds] or ['其他']
    priority = REVIEW[categories[0]][0]
    safe_path = ''.join(ch if ch.isprintable() and ch not in '`|' else f'\\u{ord(ch):04x}' for ch in path)
    return {'path': safe_path, 'status': status, 'priority': priority,
            'categories': categories, 'evidence': clues}


def report(base, target):
    base, target = resolve(base), resolve(target)
    rows = [finding(*entry) for entry in changes(base, target)]
    rows.sort(key=lambda row: (LEVELS.index(row['priority']), row['categories'][0], row['path']))
    counts = Counter(row['priority'] for row in rows)
    categories = Counter(k for row in rows for k in row['categories'])
    return {'schema_version': 1, 'base': base, 'target': target, 'notice': NOTICE,
            'summary': {'files': len(rows), 'priorities': {p: counts[p] for p in LEVELS},
                        'categories': {k: categories[k] for k in REVIEW if categories[k]},
                        'status': dict(sorted(Counter(row['status'] for row in rows).items()))},
            'review': {k: hint for k, (_, hint) in REVIEW.items() if categories[k]}, 'findings': rows}


def markdown(result):
    summary = result['summary']
    yield '# Ranxi 控制台适配审查'
    yield f"\nBASE `{result['base']}` → TARGET `{result['target']}`\n"
    yield f"> {result['notice']}\n"
    yield f"共 {summary['files']} 个文件。" + ' · '.join(f'{k} {v}' for k, v in summary['priorities'].items())
    if not summary['files']:
        return
    yield '\n| 审查项 | 涉及文件（可重叠） | 人工复核 |\n| --- | ---: | --- |'
    for kind, count in summary['categories'].items():
        yield f"| {kind} | {count} | {result['review'][kind]} |"
    yield '\nA 新增，M 变更，D 删除，T 文件类型变化。− 行号对应 BASE，+ 行号对应 TARGET。'
    for level in LEVELS:
        rows = [r for r in result['findings'] if r['priority'] == level]
        if not rows:
            continue
        yield f'\n## {level}（{len(rows)}）'
        for kind in result['review']:
            group = [r for r in rows if r['categories'][0] == kind]
            if not group:
                continue
            yield f'\n### {kind}（{len(group)}）\n'
            folded = kind in ('其他', '辅助材料')
            if folded:
                yield '<details><summary>展开文件清单</summary>\n'
            for row in group:
                others = '、'.join(row['categories'][1:])
                yield f"- {row['status']} `{row['path']}`" + (f' · {others}' if others else '')
                details = defaultdict(list)
                for clue in row['evidence']:
                    where = ''.join(prefix + str(clue[side]) for prefix, side in
                                    (('−', 'base_line'), ('+', 'target_line')) if clue[side])
                    details[clue['kind']].append(f"`{clue['change']} {clue['name']} {where}`")
                for label, values in details.items():
                    for i in range(0, len(values), 5):
                        yield f"  - {label} " + '、'.join(values[i:i + 5])
            if folded:
                yield '\n</details>'


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base', metavar='BASE')
    parser.add_argument('target', metavar='TARGET')
    parser.add_argument('--json', action='store_true', help='输出结构化 JSON')
    args = parser.parse_args(argv)
    try:
        result = report(args.base, args.target)
    except (OSError, subprocess.CalledProcessError, ValueError):
        parser.error('无法读取本地提交或差异，请检查 BASE、TARGET 及本地 Git 对象是否完整。')
    print(json.dumps(result, ensure_ascii=False, indent=2) if args.json else '\n'.join(markdown(result)))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
