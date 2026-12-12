"""Build the self-contained preview's CJK subsets from the repository's brand fonts.

Optional regeneration: python -m pip install fonttools==4.60.2 Brotli==1.1.0
"""
import json
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

studio = Path(__file__).resolve().parent
frontend = studio.parent
brand = frontend / 'public/brand'
output = studio / 'fonts'
output.mkdir(exist_ok=True)
sources = [*studio.glob('*.vue'), studio / 'fixtures.ts', frontend / 'src/components/keys/keyWorkbenchTypes.ts', frontend / 'src/components/keys/KeyWorkbench.vue', frontend / 'src/design/console/appearance.ts']
prism = frontend / 'src/design/console/prism'
sources.extend([*prism.glob('*.vue'), prism / 'preferences.ts'])
text = ''.join(source.read_text() for source in sources)
points = {ord(c) for c in text if 0x3000 <= ord(c) <= 0x9FFF or 0xFF00 <= ord(c) <= 0xFFEF}
# The document contains only normal upright headings and UI text. Numeric and Latin roles use the original Latin WOFF2 assets.
metadata = []

def create(source, family, stem, wanted):
    font = TTFont(source, recalcTimestamp=False)
    available = set(font.getBestCmap()) & wanted
    if not available:
        font.close()
        return set()
    options = subset.Options()
    options.name_IDs = ['*']
    options.name_languages = ['*']
    options.layout_features = ['*']
    sub = subset.Subsetter(options=options)
    sub.populate(unicodes=available)
    sub.subset(font)
    # The compact document-only fonts carry distinct derived font names.
    for name in font['name'].names:
        replacement = {1: family,2:'Regular',3:family+'-Preview',4:family+' Regular',6:family.replace(' ','')+'-Regular',16:family,17:'Regular'}.get(name.nameID)
        if replacement:
            name.string = replacement.encode(name.getEncoding())
    font.flavor = 'woff2'
    file = output / (stem+'.woff2')
    font.save(file)
    font.close()
    metadata.append({'face': family, 'file': file.name, 'source': str(source.relative_to(brand)), 'ranges': ','.join('U+%X'%x for x in sorted(available))})
    return available

heading = set(points)
create(brand/'fonts/iming/I.MingCP-8.10.ttf','Ritel Study Title','study-title',heading)
remaining = set(points)
font_dir = brand/'fonts/notosanscjkhk'
for source in [font_dir/'NotoSansCJKhk-ui.woff2', *sorted(font_dir.glob('NotoSansCJKhk-extended-*.woff2'))]:
    remaining -= create(source,'Ritel Study UI','study-text-'+source.stem.rsplit('-',1)[-1],remaining)
    if not remaining:
        break
(output/'manifest.json').write_text(json.dumps(metadata, ensure_ascii=False,indent=2)+'\n')
print('Embedded %d CJK codepoints across %d local text/title fonts.' % (len(points),len(metadata)))
