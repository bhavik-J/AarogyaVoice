"""Builds public/medicines.tsv, the medicine-name directory the app matches speech against.

Source: Indian Medicine Dataset (github.com/junioralive/Indian-Medicine-Dataset), about 254,000
products sold in India. Only names are kept: brand names (without strength or form, e.g.
"Glycomet-GP 1 Tablet" -> "Glycomet-GP") and their generic ingredients. No prices or makers.

Usage: python3 -I scripts/build-medicine-directory.py path/to/indian_medicine_data.csv
Output format (UTF-8 text):
  # comment lines
  =Generic<TAB>500,850    one line per generic ingredient (its position is its number), with its usual mg strengths
  Brand<TAB>3,17<TAB>20,40 brand name, the numbers of its generics, and the strengths in its product names
Strengths are kept only if at least 3 products have them (drops typos in the source data); most common first.
"""
import collections
import csv
import datetime
import json
import os
import re
import sys

FORM = re.compile(
    r'^(tablet|tablets|capsule|capsules|syrup|injection|cream|gel|drop|drops|suspension|oral|solution|ointment|'
    r'inhaler|respules|spray|lotion|powder|sachet|kit|infusion|eye|ear|nasal|soap|shampoo|liquid|granules|vial|'
    r'patch|paste|mouthwash|lozenges|softgel|rotacap|rotacaps|transcap|redicaps|expectorant|linctus|elixir|'
    r'emulsion|dusting|bar|serum|face|wash|soft|chewable|dispersible|effervescent|cartridge|penfill|flexpen|'
    r'prefilled|syringe|pen|dry|for|in|with|of)$', re.I)


def brand_base(name):
    """'Augmentin 625 Duo Tablet' -> 'Augmentin'; 'Telma-AM H Tablet' -> 'Telma-AM H'."""
    out = []
    for t in name.split():
        if re.search(r'\d', t) or FORM.match(t) or t in ('-', '+', '&', '/'):
            break
        out.append(t)
        if len(out) == 3:
            break
    return ' '.join(out).strip(' .,-/')


def generic(c):
    return re.sub(r'\s+', ' ', re.sub(r'\(.*?\)', '', c)).strip(' ,')


SALT = re.compile(r'\s+(succinate|tartrate|hydrochloride|hcl|sodium|potassium|calcium|magnesium|besylate|besilate|maleate|'
                  r'mesylate|fumarate|citrate|sulphate|sulfate|phosphate|acetate|bromide|dihydrate|monohydrate|trihydrate)\b.*$', re.I)


def top_strengths(counter, keep=3):
    return [f'{v:g}' for v, n in counter.most_common() if n >= keep]


def main(path):
    rows = [r for r in csv.DictReader(open(path, encoding='utf-8')) if r.get('Is_discontinued') == 'FALSE']
    gen_count = collections.Counter()
    gen_mg = collections.defaultdict(collections.Counter)
    brands = collections.defaultdict(lambda: [0, collections.Counter(), collections.Counter()])
    for r in rows:
        b = brand_base(r['name'])
        gens = [g for g in (generic(r['short_composition1']), generic(r['short_composition2'])) if g]
        for g in gens:
            gen_count[g] += 1
        mg = re.match(r'.*?\((\d+(?:\.\d+)?)\s*mg\)', r['short_composition1'])
        if mg and len(gens) == 1:  # single-ingredient products tell us that ingredient's strengths
            for name in {gens[0], SALT.sub('', gens[0])}:
                gen_mg[name][float(mg.group(1))] += 1
        if len(re.sub(r'[^A-Za-z]', '', b)) < 3:  # drop fragments like "P", "NS"
            continue
        brands[b][0] += 1
        brands[b][1][' + '.join(gens)] += 1
        n = re.match(re.escape(b) + r'[\s-]+(\d+(?:\.\d+)?)\b', r['name'])  # "Telma 40 Tablet" -> 40
        if n:
            brands[b][2][float(n.group(1))] += 1

    # The app's own short list (Indian brands and generics) is always included.
    here = os.path.dirname(os.path.abspath(__file__))
    extra = json.load(open(os.path.join(here, '..', 'src', 'data', 'medicines.json'), encoding='utf-8'))

    generics = [g for g, _ in gen_count.most_common()]
    for name in extra:
        if name not in brands and name not in gen_count:
            generics.append(name)
    gidx = {g: i for i, g in enumerate(generics)}

    out = [
        '# AarogyaVoice medicine directory: brand names and generic ingredients sold in India (names only).',
        '# Source: Indian Medicine Dataset, github.com/junioralive/Indian-Medicine-Dataset. Built '
        + datetime.date.today().isoformat() + ' by scripts/build-medicine-directory.py.',
    ]
    out += [f'={g}\t' + ','.join(top_strengths(gen_mg.get(g, collections.Counter()))) for g in generics]
    for b, (n, combos, mgs) in sorted(brands.items(), key=lambda kv: (-kv[1][0], kv[0].lower())):
        combo = combos.most_common(1)[0][0]
        ids = ','.join(str(gidx[g]) for g in combo.split(' + ') if g in gidx)
        out.append(f'{b}\t{ids}\t' + ','.join(top_strengths(mgs, keep=2)))
    dest = os.path.join(here, '..', 'public', 'medicines.tsv')
    open(dest, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print(f'{len(generics)} generics, {len(brands)} brands -> {os.path.relpath(dest)} ({os.path.getsize(dest) // 1024} KB)')


if __name__ == '__main__':
    main(sys.argv[1])
