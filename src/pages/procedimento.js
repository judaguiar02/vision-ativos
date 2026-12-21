import { esc } from '../util.js';
import { getInventario } from '../services.js';
import { icon } from '../icons.js';

const PASSOS = [
  ['Confira o inventário', 'Em "Selecionar inventário", escolha o cliente, o projeto e o inventário do dia. Você só vê os inventários em que foi escalado.'],
  ['Prepare o equipamento', 'Celular carregado, câmera e GPS liberados, internet para a primeira sincronização. Depois, a coleta funciona mesmo sem sinal.'],
  ['Confira seus lotes de plaquetas', 'Na tela de Coleta aparecem os lotes que a coordenação entregou a você, e a ficha já sugere a próxima plaqueta livre. Use somente essas plaquetas, anote etiquetas perdidas e peça um novo lote antes de acabar.'],
  ['Escolha centro de custo e local', 'Siga a sequência física dos ambientes, sem pular áreas. Não use um local parecido se o correto não existir: avise a coordenação.'],
  ['Identifique o bem', 'Cole a plaqueta em local visível, sempre na mesma posição para bens do mesmo tipo. Leia a plaqueta e, se houver, o nº antigo (patrimônio do cliente) e toque em Buscar.'],
  ['Preencha a ficha', 'Descrição simples padronizada, descrição completa, marca e modelo (o modelo aparece depois da marca), série, TAG, dimensão, conta, estado de conservação (A a H), idade aparente e quantidade.'],
  ['Tire as fotos', 'Uma foto do bem inteiro e outra da plaqueta, nítidas e com luz. O GPS é registrado automaticamente.'],
  ['Salve e siga', 'Use "Salvar e próximo" para já abrir a próxima plaqueta. Bens idênticos no mesmo local podem ser replicados; partes de um conjunto entram como sub-item.'],
  ['Feche o local', 'Ao terminar o ambiente, confira se nenhum bem ficou sem plaqueta e toque em "Fechar local".'],
  ['Encerre a jornada', 'Com internet, confirme que tudo foi enviado (indicador Online no menu) e informe à coordenação a última plaqueta usada e as perdidas.'],
];

export async function pageProcedimento(view, app) {
  const inv = app.ctx.inventarioId ? await getInventario(app) : null;
  view.innerHTML = `
  <p class="lead">Passo a passo da coleta em campo. Em caso de dúvida, consulte a coordenação antes de cadastrar.</p>
  ${inv?.obs ? `<div class="note">${icon('alert', 16)} <b>Orientações deste inventário:</b> ${esc(inv.obs)}</div>` : ''}
  <div class="proc">${PASSOS.map(([t, d]) => `<div class="proc-i"><div><b>${t}</b><span class="muted">${d}</span></div></div>`).join('')}</div>`;
}
