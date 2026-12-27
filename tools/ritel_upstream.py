"""Keep the Ranxi mirror verifiable and prepare isolated, reviewable merges."""
import json
from pathlib import Path
import re
import subprocess

from tools import audit_upstream_merge as review, ritel_upstream_report as changes

ROOT = Path(__file__).resolve().parents[1]
LOCK = 'tools/ranxi.lock.json'
URL = 'https://github.com/ranxi2001/sub2api.git'
CACHE = 'refs/ritel/ranxi/'
TAG = re.compile(r'v[0-9]+\.[0-9]+\.[0-9]+')
PROTECTED = ('ritel-console', 'contracts', 'ritel', LOCK, 'tools/ritel_*', 'tools/audit_upstream_merge.py')


def git(*args, cwd=ROOT):
    return subprocess.check_output(['git', *args], cwd=cwd, text=True).strip()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def version(tag):
    require(isinstance(tag, str) and TAG.fullmatch(tag), '需要正式版本号，例如 v2.32.5')
    return tuple(map(int, tag[1:].split('.')))


def lock(tag, commit):
    version(tag)
    require(isinstance(commit, str) and re.fullmatch('[0-9a-f]{40}', commit), '锁文件需要完整的 Git 提交号')
    return dict(repository=URL, branch='production', tag=tag, commit=commit,
                frontend_tree=git('rev-parse', '--verify', commit + ':frontend'))


def read_lock(ref='HEAD'):
    data = json.loads(git('show', ref + ':' + LOCK))
    require(data == lock(data['tag'], data['commit']), 'Ranxi 锁文件来源或镜像指纹不匹配')
    require(git('merge-base', data['commit'], ref) == data['commit'], '锁定提交不在历史中，请检查完整历史')
    require(git('rev-parse', ref + ':frontend') == data['frontend_tree'], 'frontend/ 与锁定的 Ranxi 镜像不一致')
    require(not git('ls-tree', '-r', '--name-only', ref, '--', '.github/workflows'), '存在活动工作流')
    return data


def check_local():
    dirty = git('status', '--porcelain', '-uall', '--', LOCK, 'frontend', '.github/workflows')
    require(not dirty, f'镜像、锁或工作流有未提交的变化，请先复核\n{dirty}')
    return read_lock()


def source():
    url = git('remote', 'get-url', 'upstream')
    require(url.removesuffix('.git') in (URL.removesuffix('.git'), 'git@github.com:ranxi2001/sub2api',
                                        'ssh://git@github.com/ranxi2001/sub2api'),
            'upstream 必须指向 ' + URL)


def releases(lines):
    refs = {ref: sha for sha, ref in (line.split() for line in lines.splitlines())}
    tags = {ref[10:]: refs.get(ref + '^{}', sha) for ref, sha in refs.items()
            if ref.startswith('refs/tags/') and TAG.fullmatch(ref[10:])}
    require(tags and 'refs/heads/production' in refs, '无法识别 Ranxi production 或正式版本')
    return refs['refs/heads/production'], tags


def fetch(current, requested=None):
    source()
    head, tags = releases(git('ls-remote', 'upstream', 'refs/heads/production', 'refs/tags/v*'))
    require(tags.get(current['tag']) == current['commit'], '远端已移动或删除锁定标签，请人工复核')
    tag = requested or max(tags, key=version)
    require(tag in tags, '找不到所选正式标签')
    # Dedicated refs leave both local tags and the caller's FETCH_HEAD untouched.
    git('fetch', '--atomic', '--no-tags', '--no-write-fetch-head', '--no-recurse-submodules', '--refmap=',
        'upstream', f'refs/heads/production:{CACHE}production', f'refs/tags/{tag}:{CACHE}tags/{tag}')
    require(head == git('rev-parse', CACHE + 'production') and tags[tag] == review.commit(CACHE + 'tags/' + tag),
            '检查期间远端发生变化，请重新检查')
    return tag


def target(current, tag):
    require(version(tag) >= version(current['tag']), '上游更新不允许降级')
    sha = review.commit(CACHE + 'tags/' + tag)
    require(git('merge-base', current['commit'], sha) == current['commit'] and
            git('merge-base', sha, CACHE + 'production') == sha, '目标必须位于锁定版本到 production 的历史中')
    return lock(tag, sha)


def check(offline):
    current = check_local()
    print('Ranxi', current['tag'], current['commit'], '· frontend/ 镜像一致', flush=True)
    if not offline:
        latest = target(current, fetch(current))
        head = git('rev-parse', CACHE + 'production')
        print('正式版', latest['tag'], latest['commit'])
        print('production', head, '· 正式版之后的提交数', git('rev-list', '--count', latest['commit'] + '..' + head))
        if current != latest:
            print(f"./ritel upstream report {latest['tag']}\n./ritel upstream sync {latest['tag']}")


def report(base, ref, as_json):
    def cached(value):
        if TAG.fullmatch(value) and git('for-each-ref', '--format=%(refname)', CACHE + 'tags/' + value):
            return CACHE + 'tags/' + value
        return value

    data = changes.report(cached(base) if base else read_lock()['commit'], cached(ref))
    print(json.dumps(data, ensure_ascii=False, indent=2) if as_json else '\n'.join(changes.markdown(data)))


def archive_workflows(work, tag):
    # Only the brand-new candidate is touched. HEAD had no active workflow.
    if not git('ls-files', '--', '.github/workflows', cwd=work):
        return
    prefix = '.github/workflow-archive/ranxi-' + tag
    require(not (work/prefix).exists(), '已存在同版本的工作流归档，请复核')
    # A modify/delete conflict leaves the upstream file in this fresh checkout.
    # Move the incoming files only. Other paths can still have unresolved conflicts.
    (work/prefix).parent.mkdir(exist_ok=True, parents=True)
    (work/'.github/workflows').rename(work/prefix)
    git('add', '-A', '-f', '--', '.github/workflows', prefix, cwd=work)
    require(not git('ls-files', '--', '.github/workflows', cwd=work), '仍存在活动工作流，停止同步')
    print('已将上游工作流改动放入非活动目录', prefix, flush=True)


def sync(tag, offline):
    require(not git('status', '--porcelain', '-uall'), '请先保存本地改动到独立分支，或使用干净检出')
    require(not (ROOT/git('rev-parse', '--git-path', 'MERGE_HEAD')).exists(), '当前有未完成的合并')
    start = git('rev-parse', 'HEAD')
    current = check_local()
    if offline:
        source()
        require(tag, '离线同步需指定已检查过的正式标签')
    else:
        tag = fetch(current, tag)
    if tag == current['tag']:
        print('已锁定', tag)
        return
    new = target(current, tag)
    base, sha = current['commit'], new['commit']
    require(git('rev-parse', 'HEAD') == start, '检查期间当前分支发生变化，请重新检查')
    require(git('merge-base', start, sha) == base, '上游历史与锁定基线有偏差，请先审查已有合并')
    require(not git('diff', '--name-only', base, sha, '--', *PROTECTED, '.github/workflow-archive'), '上游改到了 Ritel 专用目录或工具，请单独审查')
    text = '\n'.join(changes.markdown(changes.report(base, sha))) + '\n'
    work = ROOT.with_name(f'{ROOT.name}-ranxi-{tag}')
    require(not work.exists(), f'候选目录已存在，请检查 {work}')
    git('worktree', 'add', '-b', 'sync/ranxi-' + tag, str(work), start)
    path = Path(git('rev-parse', '--absolute-git-dir', cwd=work))/'console-review.md'
    path.write_text(text, encoding='utf-8')
    print(f'候选目录 {work}\n适配报告 {path}\n仅在候选目录内审查、提交或执行 git merge --abort。', flush=True)
    result = subprocess.run(['git', '-c', 'rerere.enabled=false', 'merge', '--no-ff', '--no-commit', sha], cwd=work)
    require(git('rev-parse', '--verify', 'MERGE_HEAD', cwd=work) == sha, '未能准备合并')
    archive_workflows(work, tag)
    # Never blanket-restore a side. Only advance the lock when Git itself produced the exact mirror.
    require(not git('diff', '--cached', '--name-only', sha, '--', 'frontend', cwd=work)
            and not git('diff', '--name-only', '--', 'frontend', cwd=work), '上游镜像合并有差异，停止更新锁')
    require(not git('diff', '--cached', '--name-only', start, '--', *PROTECTED, cwd=work), 'Ritel 专用代码出现意外更改')
    (work/LOCK).write_text(json.dumps(new, indent=2) + '\n', encoding='utf-8')
    git('add', '--', LOCK, cwd=work)
    require(result.returncode in (0, 1) and not git('ls-files', '--unmerged', cwd=work),
            '请在候选目录逐项处理冲突，原工作区未变更')
    print('合并已暂存，尚未提交。审查并提交后运行 ./ritel upstream audit HEAD^1')


def audit(local, candidate, verbose):
    local, candidate = map(review.commit, (local, candidate))
    old, new = read_lock(local), read_lock(candidate)
    require(version(new['tag']) > version(old['tag']) and
            git('merge-base', local, new['commit']) == old['commit'], '候选不符合锁定的升级范围')
    require(git('rev-parse', local + ':ritel-console') == git('rev-parse', candidate + ':ritel-console'),
            '同步时改变了自研控制台，请将前端适配放在独立提交中')
    return review.audit(local, new['commit'], candidate, verbose=verbose,
                        workflow_archive='ranxi-' + new['tag'])
