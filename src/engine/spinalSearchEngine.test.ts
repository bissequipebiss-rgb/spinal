import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPINAL_DATA,
  buscar,
  resumoLocal,
  gerarRespostaSintese,
  formatarBrlAnual,
  localizarTrechoNoDocumento,
} from './spinalSearchEngine';

test('buscar: detecta cliente Alfa Alimentos e retorna pendências ordenadas por gravidade', () => {
  const res = buscar('Alfa Alimentos: o que não está válido?');
  assert.equal(res.clienteDetectado?.id, 'ALFA');
  assert.deepEqual(
    res.contratos.map((c) => c.contrato.id),
    ['C1', 'C4', 'C2'] // C5 só tem pontos de atenção
  );
  assert.ok(res.totalInvalidas >= 9);
});

test('buscar: contrato específico (código ou fornecedor) tem prioridade sobre o nome do cliente', () => {
  assert.equal(buscar('Alfa Alimentos contrato C4').contratoDetectado?.id, 'C4');
  assert.equal(buscar('Embalix: foro e problemas').contratoDetectado?.id, 'C2');
});

test('buscar: detecta tema P2 (juros / Lei 14.905) e sinaliza revisão do playbook', () => {
  const res = buscar('juros de mora e Lei 14.905');
  assert.ok(res.temasDetectados.includes('P2'));
  assert.ok(res.posicoesSuspeitasNoEscopo.some((p) => p.codigo === 'P2'));
  const sintese = gerarRespostaSintese(res);
  assert.ok(sintese.includes('C1'));
  assert.ok(sintese.includes('Playbook'));
});

test('SPINAL_DATA: base inicial vem dos 4 PDFs enviados', () => {
  assert.deepEqual(SPINAL_DATA.contratos.map((c) => c.id), ['C1', 'C2', 'C4', 'C5']);
  assert.deepEqual(SPINAL_DATA.clientes.map((c) => c.nome), ['Alfa Alimentos']);
});

test('formatarBrlAnual: valores abaixo de R$ 500 nunca aparecem como R$ 0 mil/ano', () => {
  assert.equal(formatarBrlAnual(450), 'R$ 450/ano');
  assert.equal(formatarBrlAnual(1200000), 'R$ 1.200 mil/ano');
});

test('localizarTrechoNoDocumento: encontra trecho de 28 chars mesmo com quebra de linha com hífen', () => {
  const paginasComQuebra = [
    {
      numeroPagina: 1,
      cabecalho: 'TESTE QUEBRA DE LINHA PDF',
      clausulas: [
        {
          numero: '7.3',
          titulo: 'Juros',
          texto: 'Incidirão juros de mora de 2% ao mês cumu-\nlados com variação positiva do IGP-M.',
        },
      ],
    },
  ];
  const loc = localizarTrechoNoDocumento(
    paginasComQuebra,
    'juros de mora de 2% ao mês cumulados com variação positiva do IGP-M'
  );
  assert.equal(loc.encontrado, true);
  assert.equal(loc.numeroPagina, 1);
  assert.equal(loc.clausulaNumero, '7.3');
});

test('resumoLocal: descreve quantos contratos e tipos de pontos existem no escopo', () => {
  const texto = resumoLocal(buscar('DataGuard'));
  assert.ok(texto.includes('C4'));
  assert.ok(texto.includes('cláusulas não válidas'));
});
