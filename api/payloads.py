"""Payload builders, ported from src/tools/qr/app.js. All raise ValueError on bad input."""
import re
import unicodedata
from datetime import date
from urllib.parse import quote


def esc_wifi(s):
    return re.sub(r'([\;,:"])', r'\\\1', s)


def esc_vcard(s):
    return re.sub(r'([\\,;])', r'\\\1', s).replace('\n', '\\n')


def ascii_only(s):
    return re.sub('[̀-ͯ]', '', unicodedata.normalize('NFD', s))


def mod97(digits):
    r = 0
    for i in range(0, len(digits), 7):
        r = int(str(r) + digits[i:i + 7]) % 97
    return r


def iban_digits(s):
    return ''.join(str(ord(c) - 55) if 'A' <= c <= 'Z' else c for c in s)


def iban_ok(iban):
    return mod97(iban_digits(iban[4:] + iban[:4])) == 1


def cz_mod11(s):
    w = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1]
    return sum(int(d) * w[i] for i, d in enumerate(s.rjust(10, '0'))) % 11 == 0


def parse_account(raw):
    """Czech account (prefix-number/bank) or any IBAN -> IBAN string."""
    s = re.sub(r'\s+', '', raw).upper()
    if not s:
        raise ValueError('Enter an account number')
    if re.fullmatch(r'[A-Z]{2}\d{2}[A-Z0-9]{10,30}', s):
        if not iban_ok(s):
            raise ValueError('IBAN checksum does not match')
        return s
    m = re.fullmatch(r'(?:(\d{1,6})-)?(\d{2,10})/(\d{4})', s)
    if not m:
        raise ValueError('Use 123456789/0600, 19-123456789/0100 or an IBAN')
    pre, num, bank = m.group(1) or '', m.group(2), m.group(3)
    bban = bank + pre.rjust(6, '0') + num.rjust(10, '0')
    check = str(98 - mod97(iban_digits(bban + 'CZ00'))).rjust(2, '0')
    if (pre and not cz_mod11(pre)) or not cz_mod11(num):
        raise ValueError('Account number fails the mod-11 check')
    return 'CZ' + check + bban


def parse_amount(raw):
    s = re.sub(r'\s', '', raw or '').replace(',', '.', 1)
    if not s:
        return None
    try:
        n = float(s)
    except ValueError:
        n = 0
    if not 0 < n <= 9999999.99 or n != n:
        raise ValueError('Amount must be between 0.01 and 9 999 999.99')
    return f'{n:.2f}'


def wifi(ssid, password, security, hidden):
    ssid = ssid.strip()
    if not ssid:
        raise ValueError('Enter the network name')
    return (f'WIFI:T:{security};S:{esc_wifi(ssid)};'
            + (f'P:{esc_wifi(password)};' if security != 'nopass' else '')
            + ('H:true;' if hidden else '') + ';')


def contact(first, last, org, title, tel, email, url, adr):
    f, l = first.strip(), last.strip()
    out = ['BEGIN:VCARD', 'VERSION:3.0', f'N:{esc_vcard(l)};{esc_vcard(f)};;;',
           f"FN:{esc_vcard(' '.join(x for x in (f, l) if x))}"]
    for key, v in (('ORG', org), ('TITLE', title), ('TEL;TYPE=CELL', tel), ('EMAIL', email), ('URL', url)):
        if v.strip():
            out.append(f'{key}:{esc_vcard(v.strip())}')
    if adr.strip():
        out.append(f'ADR:;;{esc_vcard(adr.strip())};;;;')
    out.append('END:VCARD')
    if not f and not l and len(out) < 6:
        raise ValueError('Fill in at least a name')
    return '\n'.join(out)


def email(to, subject, body):
    enc = lambda s: quote(s, safe="-_.!~*'()")
    q = []
    if subject.strip():
        q.append('subject=' + enc(subject.strip()))
    if body:
        q.append('body=' + enc(body))
    return 'mailto:' + to.strip() + ('?' + '&'.join(q) if q else '')


def sms(to, body):
    return f"SMSTO:{re.sub(r'\s', '', to)}:{body}"


def tel(number):
    if not number.strip():
        raise ValueError('Enter a phone number')
    return 'tel:' + re.sub(r'[\s()-]', '', number.strip())


def geo(lat, lon):
    if not (abs(lat) <= 90 and abs(lon) <= 180):
        raise ValueError('Latitude must be within +-90 and longitude within +-180')
    def fmt(x):
        s = ('%.8f' % x).rstrip('0').rstrip('.')
        return '0' if s in ('', '-0') else s
    return f'geo:{fmt(lat)},{fmt(lon)}'


def qr_platba(account, amount, currency, due, vs, ss, ks, message, name):
    iban = parse_account(account)
    am = parse_amount(amount)
    clean = lambda s, n: ascii_only(s).replace('*', '')[:n]
    p = ['SPD', '1.0', 'ACC:' + iban]
    if am:
        p.append('AM:' + am)
    p.append('CC:' + currency)
    if due:
        p.append('DT:' + due.strftime('%Y%m%d'))
    for key, v in (('X-VS', vs), ('X-SS', ss), ('X-KS', ks)):
        d = re.sub(r'\D', '', v or '')[:10]
        if d:
            p.append(key + ':' + d)
    if message.strip():
        p.append('MSG:' + clean(message.strip(), 60))
    if name.strip():
        p.append('RN:' + clean(name.strip(), 35))
    return '*'.join(p)


def sepa(account, amount, name, bic, message):
    iban = parse_account(account)
    am = parse_amount(amount)
    name = name.strip()
    if not name:
        raise ValueError('SEPA payments need a recipient name')
    lines = ['BCD', '002', '1', 'SCT', bic.strip().upper(), name[:70], iban,
             'EUR' + am if am else '', '', '', message.strip()[:140]]
    while lines[-1] == '':
        lines.pop()
    return '\n'.join(lines)
