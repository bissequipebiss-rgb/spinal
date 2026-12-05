import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeContract, parseContract } from './contractAnalyzer';
import { CONTRACT_FIXTURES } from '../data/contractFixtures';
import { localizarTrechoNoDocumento } from './spinalSearchEngine';

const fixture = (prefix: string) => CONTRACT_FIXTURES.find((f) => f.fileName.startsWith(prefix))!;
const analyze = (prefix: string) => analyzeContract(fixture(prefix), '2026-12-05').contrato;
const summary = (prefix: string) => analyze(prefix).itens.map((i) => `${i.tipo}:${i.posicao}:${i.clausula}`);

test('parseContract: extrai partes, vigência, valor e cláusulas do C1', () => {
  const p = parseContract(fixture('C1'));
  assert.equal(p.id, 'C1');
  assert.equal(p.contratante, 'Alfa Alimentos S.A.');
  assert.equal(p.contratada, 'Nuvem Clara Tecnologia Ltda.');
  assert.equal(p.contratanteSede, 'Campinas/SP');
  assert.equal(p.vigenciaFim, '31/01/2029');
  assert.equal(p.valorAnual, 360000);
  assert.ok(p.clausulas.some((c) => c.numero === '16.1' && /Campinas/.test(c.texto)));
});

test('C1: juros + IGP-M, tributos sem CBS/IBS, limite de 6 meses e prazo para reclamar', () => {
  assert.deepEqual(summary('C1'), ['invalida:P2:5.1', 'invalida:P3:3.3', 'invalida:P1:10.1', 'invalida:P1:10.3']);
});

test('C2: juros de 2% + IGP-M e foro no domicílio da contratada', () => {
  assert.deepEqual(summary('C2'), ['invalida:P2:5.1', 'atencao:P5:14.1']);
});

test('C4: incidente de dados em 10 dias úteis viola o playbook', () => {
  assert.ok(summary('C4').includes('invalida:P4:8.3'));
});

test('C5: cláusula de mora quebrada entre páginas pede confirmação de leitura; assinatura física', () => {
  const c5 = analyze('C5');
  const mora = c5.itens.find((i) => i.posicao === 'P2')!;
  assert.equal(mora.tipo, 'atencao');
  assert.ok(mora.leitura < 0.8);
  assert.ok(c5.itens.some((i) => i.posicao === 'P6' && i.tipo === 'atencao'));
  assert.equal(c5.status, 'atencao');
});

test('todo trecho apontado é localizado na cláusula certa do documento', () => {
  for (const f of CONTRACT_FIXTURES) {
    const c = analyzeContract(f, '2026-12-05').contrato;
    for (const item of c.itens) {
      const loc = localizarTrechoNoDocumento(c.paginas, item.trecho);
      assert.equal(loc.clausulaNumero, item.clausula, `${c.id} ${item.clausula}`);
    }
  }
});
