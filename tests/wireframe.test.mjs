/**
 * Regression checks for the actual embedded wireframe script.
 * Minimal DOM stubs exercise calculations, references and draft serialization.
 * These tests do NOT verify browser layout, native validation, dialog focus,
 * responsive behavior, keyboard interaction, or accessibility conformance.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../design/wireframe.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]);

function harness(){
  const dom=new Map(),storage=new Map();
  let active=null;
  class ElementStub{
    constructor(id){this.id=id;this.listeners={};this.dataset={};this._value='';this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;this.checked=false;}
    set value(v){this._value=String(v)}
    get value(){return this._value}
    addEventListener(name,fn){this.listeners[name]=fn}
    setAttribute(name,value){this[name]=value}
    removeAttribute(name){delete this[name]}
    focus(){active=this}
    setCustomValidity(value){this.validityMessage=value}
    reportValidity(){return !this.validityMessage}
    reset(){
      for(const id of ['rationale','decision-owner','review-date'])dom.get(id).value='';
      for(const id of ['action-expand','action-revise','action-retain','action-test'])dom.get(id).checked=false;
    }
    showModal(){this.open=true}
    close(){this.open=false;this.listeners.close?.()}
    click(){this.listeners.click?.()}
  }
  for(const match of html.matchAll(/id="([^"]+)"/g))dom.set(match[1],new ElementStub(match[1]));
  dom.get('embedded-packets').textContent=scripts[0];
  dom.get('embedded-reviews').textContent=scripts[1];
  dom.get('example').value='quality-regression';
  const steps=[0,1,2].map(n=>{const element=new ElementStub('step'+n);element.dataset.step=String(n);return element});
  const document={
    getElementById(id){assert(dom.has(id),'Unknown element '+id);return dom.get(id)},
    querySelectorAll(selector){return selector==='.step'?steps:[]},
    querySelector(selector){const value=selector.match(/value="([^"]+)"/)?.[1];return dom.get({expand:'action-expand',revise:'action-revise',retain:'action-retain',test_more:'action-test'}[value])},
    addEventListener(){},
    get activeElement(){return active},
    createElement(){return new ElementStub('created')}
  };
  const context={
    document,console,Intl,JSON,Number,String,Math,Set,Map,Date,Blob,URL,setTimeout,
    window:{scrollTo(){}},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    FormData:class{get(){return context.selectedAction??null}}
  };
  vm.createContext(context);
  vm.runInContext(scripts.at(-1),context);
  const element=id=>dom.get(id);
  const switchPacket=id=>{element('example').value=id;context.loadScenario()};
  const submit=(action='revise')=>{
    context.selectedAction=action;
    element('rationale').value='The decision follows the supplied observations and disclosed assumptions.';
    element('decision-owner').value='Operations owner';
    element('review-date').value='2026-12-08';
    element('decision-form').listeners.submit({preventDefault(){}});
  };
  return {context,element,storage,switchPacket,submit};
}

test('wireframe embeds the canonical demo packets and authored reviews',()=>{
  const ids=['quality-regression','supported-pilot','missing-evidence'];
  const packets=ids.map(id=>JSON.parse(readFileSync(new URL('../data/demo/'+id+'.json',import.meta.url),'utf8')));
  const reviews=ids.map(id=>JSON.parse(readFileSync(new URL('../data/example-reviews/'+id+'.json',import.meta.url),'utf8')));
  assert.deepEqual(JSON.parse(scripts[0]),packets);
  assert.deepEqual(JSON.parse(scripts[1]),reviews);
  new vm.Script(scripts.at(-1));
});

test('three examples retain distinct quality, coverage and human-work states',()=>{
  const h=harness();
  assert.match(h.element('quality-body').innerHTML,/95\.6%/);
  assert.match(h.element('quality-body').innerHTML,/96\.2%/);
  assert.equal(h.element('action-expand').disabled,true);
  h.switchPacket('supported-pilot');
  assert.equal(h.element('action-expand').disabled,false);
  assert.match(h.element('quality-body').innerHTML,/97\.9%/);
  assert.match(h.element('work-values').innerHTML,/7\.5/);
  h.switchPacket('missing-evidence');
  assert.equal(h.element('action-expand').disabled,true);
  assert.match(h.element('coverage-line').innerHTML,/96\.0%/);
  assert.match(h.element('coverage-line').innerHTML,/40 candidate outcomes unresolved/);
  assert.equal(h.element('work-values').textContent,'Candidate total unavailable');
});

test('scenario arithmetic handles 25%, 40% and zero volume',()=>{
  const h=harness();
  h.element('realization').value='25';h.context.updateEconomics();
  assert.equal(h.element('net-value').textContent,'-$750');
  h.element('realization').value='40';h.context.updateEconomics();
  assert.equal(h.element('net-value').textContent,'$6,000');
  h.element('monthly-cases').value='0';h.context.updateEconomics();
  assert.equal(h.element('net-value').textContent,'-$12,000');
  assert.match(h.element('break-even').innerHTML,/unavailable/);
});

test('unsafe integers and derived overflow cannot become displayed or saved results',()=>{
  const h=harness();
  h.element('minutes-saved').value='1e308';h.context.updateEconomics();
  assert.equal(h.element('net-value').textContent,'Not available');
  assert.match(h.element('calculation-error').textContent,/too large/);
  h.submit('test_more');
  assert.equal(h.storage.size,0);
  h.element('minutes-saved').value='1.5';h.element('monthly-cases').value='9007199254740992';h.context.updateEconomics();
  assert.match(h.element('calculation-error').textContent,/safely/);
  h.submit('test_more');
  assert.equal(h.storage.size,0);
});

test('a missing span is not presented as a resolved citation',()=>{
  const h=harness();
  h.context.showSource('pilot-data','missing-span');
  assert.equal(h.element('source-title').textContent,'Source span unavailable');
  h.context.showSource('missing-source','m4');
  assert.equal(h.element('source-title').textContent,'Source unavailable');
  h.context.showSource('pilot-data','m4');
  assert.match(h.element('source-body').innerHTML,/successful=80/);
});

test('unknown assumptions remain null in a non-expansion record with provenance',()=>{
  const h=harness();
  h.element('monthly-cases').value='';h.context.updateEconomics();h.submit('test_more');
  const record=JSON.parse(h.storage.get('ail-wireframe-quality-regression'));
  assert.equal(record.scenario_status,'unavailable');
  assert.equal(record.scenario_inputs.monthly_cases,null);
  assert.equal(record.scenario_result,null);
  assert.equal(record.review_provenance.mode,'scripted_example');
  assert.equal(record.evidence_snapshot.policy_ref,'demo-policy-v1');
  assert.equal(record.evidence_snapshot.sources.length,4);
  assert.equal(record.review_findings.length,4);
  assert(record.next_evidence.evidence_needed);
});

test('restored drafts require current binding and re-save before download',()=>{
  const h=harness();h.submit('revise');
  assert.equal(h.element('download-record').disabled,false);
  h.context.loadScenario();
  assert.match(h.element('save-status').textContent,/restored/);
  assert.equal(h.element('download-record').disabled,true);
  const original=JSON.parse(h.storage.get('ail-wireframe-quality-regression'));
  for(const mutate of [
    r=>{r.packet_id='wrong-packet'},
    r=>{r.packet_version='old-version'},
    r=>{r.authored_review_run_id='different-review'},
    r=>{r.evidence_snapshot.policy_ref='different-policy'},
    r=>{r.selected_action='expand'}
  ]){
    const changed=structuredClone(original);mutate(changed);
    h.storage.set('ail-wireframe-quality-regression',JSON.stringify(changed));h.context.loadScenario();
    assert.match(h.element('save-status').textContent,/invalid or belongs/);
    assert.equal(h.element('download-record').disabled,true);
  }
});

test('a blocked expansion or absent action cannot be recorded',()=>{
  const h=harness();h.submit('expand');assert.equal(h.storage.size,0);
  h.submit(null);assert.equal(h.storage.size,0);
  h.switchPacket('supported-pilot');h.element('hourly-value').value='';h.context.updateEconomics();
  h.submit('expand');assert.equal(h.storage.size,0);
});
