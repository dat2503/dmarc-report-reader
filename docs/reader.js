'use strict';
const $ = s => document.querySelector(s);
const input = $('input'), area = $('textarea'), output = $('article'), statusBox = $('[role=status]');
const MiB = 1024 ** 2;
const ns = 'urn:ietf:params:xml:ns:dmarc-2.0';
function check(condition, message = 'Invalid or incomplete DMARC report.') {
  if (!condition) throw new Error(message);
}

async function readFile(file) {
  check(file.size <= 5 * MiB, 'File exceeds 5 MiB.');
  check(/\.(xml|gz)$/i.test(file.name), 'Choose an XML or .gz file.');
  let stream = file.stream();
  if (/\.gz$/i.test(file.name)) {
    check(window.DecompressionStream, 'Extract gzip first in this browser.');
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  }
  const reader = stream.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
  let bytes = 0, xml = '';
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) return xml + decoder.decode();
      bytes += value.length;
      check(bytes <= 10 * MiB, 'Expanded XML exceeds 10 MiB.');
      xml += decoder.decode(value, {stream:true});
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

function parseReport(xml) {
  check(xml.length && xml.length <= 10 * MiB && new TextEncoder().encode(xml).length <= 10 * MiB,
    'Enter XML up to 10 MiB.');
  check(!/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)/i.test(xml), 'DTD, entities and processing instructions are blocked.');
  check(xml.split('<', 300001).length <= 300000, 'Too many XML tags.');
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  check(!root.getElementsByTagNameNS('*','parsererror').length && root.localName === 'feedback' && [null, ns, 'urn:ietf:params:xml:ns:dmarc-1.0'].includes(root.namespaceURI),
    'Expected a well-formed DMARC feedback report.');
  const many = (el, name) => Array.from(el?.children || []).filter(n =>
    n.localName === name && n.namespaceURI === root.namespaceURI);
  function one(el, name, required = true) {
    const nodes = many(el, name);
    check(nodes.length === 1 || (!required && !nodes.length), 'Missing or duplicate field: ' + name);
    return nodes[0];
  }
  function field(el, name, required = true) {
    const node = one(el, name, required);
    if (!node) return '—';
    const value = node.textContent.trim();
    check(!node.childElementCount && value.length && value.length <= 512 && !/[\u202a-\u202e\u2066-\u2069]/.test(value),
      'Invalid field: ' + name);
    return value;
  }
  function auth(el, method) {
    return many(el, method).map(n => field(n,'result') + ' · ' + field(n,'domain')).join('\n') || '—';
  }
  const domain = field(one(root,'policy_published'),'domain');
  const org = field(one(root,'report_metadata'),'org_name',false);
  const records = many(root,'record');
  check(records.length && records.length <= 5000, 'Expected 1 to 5,000 records.');
  let total = 0, passed = 0;
  const rows = records.map(record => {
    const row = one(record,'row'), policy = one(row,'policy_evaluated');
    const results = one(record,'auth_results',false);
    const count = field(row,'count');
    check(/^\d+$/.test(count) && Number(count) > 0 && Number.isSafeInteger(total += Number(count)), 'Invalid or unsafe message count.');
    const spf = field(policy,'spf'), dkim = field(policy,'dkim');
    check([spf,dkim].every(v => ['pass','fail'].includes(v)), 'Invalid alignment result.');
    const pass = spf === 'pass' || dkim === 'pass';
    if (pass) passed += Number(count);
    return [field(row,'source_ip'),field(one(record,'identifiers',false),'header_from',false),
      Number(count).toLocaleString(),field(policy,'disposition'),pass?'pass':'fail',spf,dkim,auth(results,'spf'),auth(results,'dkim')];
  });
  return {domain,org,total,passed,rows};
}

function render({domain,org,total,passed,rows}) {
  function add(parent, tag, text = '') {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  add(output,'h2',domain);
  add(output,'p','Reporter: ' + org + ' · ' + rows.length + ' records');
  add(output,'strong',total.toLocaleString() + ' messages · ' + passed.toLocaleString() + ' DMARC pass · ' + (total-passed).toLocaleString() + ' DMARC fail');
  add(output,'p','Alignment comes from policy_evaluated. Raw results list each reported check. A dash means unavailable.');
  const wrap = add(output,'div');
  wrap.className = 'scroll';
  wrap.tabIndex = 0;
  const table = add(wrap,'table'), head = add(table,'tr');
  for (const title of ['Source IP','Header From','Messages','Disposition','DMARC','SPF aligned','DKIM aligned','Raw SPF','Raw DKIM']) add(head,'th',title);
  for (const row of rows) {
    const tr = add(table,'tr');
    row.forEach((v,i) => {
      const cell = add(tr,'td',v);
      if (i >= 4 && i <= 6) cell.className = v;
    });
  }
  output.hidden = false;
  output.focus();
}

let revision = 0;
const hint = $('#filename').textContent;
function reset() {
  revision++;
  output.hidden = true;
  output.replaceChildren();
  statusBox.textContent = '';
  $('#filename').textContent = input.files[0]?.name || hint;
}
area.oninput = () => { input.value = ''; reset(); };
input.onchange = () => { area.value = ''; reset(); };
$('#clear').onclick = () => { area.value = input.value = ''; reset(); };
$('#read').onclick = async () => {
  reset();
  const id = revision;
  try {
    const xml = input.files.length ? await readFile(input.files[0]) : area.value;
    if (id === revision) render(parseReport(xml));
  } catch (error) {
    if (id === revision) statusBox.textContent = error.message || 'Cannot read this file.';
  }
};
$('#sample').onclick = () => {
  input.value = '';
  area.value = `<feedback xmlns="urn:ietf:params:xml:ns:dmarc-2.0">
  <report_metadata>
    <org_name>Sample receiver</org_name><email>reports@example.net</email>
    <report_id>demo</report_id><date_range><begin>1735689600</begin><end>1735775999</end></date_range>
  </report_metadata>
  <policy_published><domain>example.org</domain><p>reject</p><discovery_method>treewalk</discovery_method></policy_published>
  <record>
    <row><source_ip>192.0.2.8</source_ip><count>84</count>
      <policy_evaluated><disposition>pass</disposition><dkim>pass</dkim><spf>fail</spf></policy_evaluated>
    </row>
    <identifiers><envelope_from>example.net</envelope_from><header_from>example.org</header_from></identifiers>
    <auth_results>
      <dkim><domain>example.org</domain><result>pass</result><selector>mail</selector></dkim>
      <spf><domain>example.net</domain><result>pass</result></spf>
    </auth_results>
  </record>
  <record>
    <row><source_ip>2001:db8::1</source_ip><count>6</count>
      <policy_evaluated><disposition>reject</disposition><dkim>fail</dkim><spf>fail</spf></policy_evaluated>
    </row>
    <identifiers><envelope_from>example.org</envelope_from><header_from>example.org</header_from></identifiers>
    <auth_results><spf><domain>example.org</domain><result>fail</result></spf></auth_results>
  </record>
</feedback>`;
  $('#read').click();
};

