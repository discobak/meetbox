// Músicas do Parque (Kevin MacLeod, incompetech.com). Botão de ligar/desligar em todas as páginas.
(() => {
  const musicas = [
    ['Funky Chunk', 'musica/FunkyChunk.mp3'],
    ['Funky One', 'musica/FunkyOne.mp3'],
    ['Wallpaper', 'musica/Wallpaper.mp3'],
    ['Funk Game Loop', 'musica/FunkGameLoop.mp3'],
  ];
  let i = Number(sessionStorage.getItem('meetbox-faixa') || 0) % musicas.length;
  const audio = new Audio(); audio.volume = 0.35; audio.preload = 'none';

  const caixa = document.createElement('div');
  caixa.className = 'som';
  caixa.innerHTML = `
    <button class="som-liga" title="Ligar ou desligar a música">♪</button>
    <span class="som-nome"></span>
    <button class="som-prox" title="Próxima música">⏭</button>`;
  document.body.appendChild(caixa);
  const liga = caixa.querySelector('.som-liga'), nome = caixa.querySelector('.som-nome');

  function carregar() { audio.src = musicas[i][1]; nome.textContent = musicas[i][0]; sessionStorage.setItem('meetbox-faixa', i); }
  function desenhar() { caixa.classList.toggle('tocando', !audio.paused); liga.textContent = audio.paused ? '♪' : '❚❚'; }
  function tocar() { audio.play().then(() => localStorage.setItem('meetbox-musica', 'sim')).catch(() => {}); }

  liga.onclick = () => { if (audio.paused) tocar(); else { audio.pause(); localStorage.setItem('meetbox-musica', 'nao'); } };
  caixa.querySelector('.som-prox').onclick = () => { i = (i + 1) % musicas.length; carregar(); tocar(); };
  audio.onended = () => { i = (i + 1) % musicas.length; carregar(); tocar(); };
  audio.onplay = audio.onpause = desenhar;

  carregar(); desenhar();
  // começa ligada, a não ser que a pessoa tenha desligado.
  // O navegador não deixa tocar som antes de a pessoa mexer na página: aí começa no primeiro clique, tecla ou rolagem.
  if (localStorage.getItem('meetbox-musica') !== 'nao') {
    tocar();
    const primeiro = (e) => {
      if (e.target instanceof Element && e.target.closest('.som')) return; // o próprio botão já cuida
      if (audio.paused && localStorage.getItem('meetbox-musica') !== 'nao') tocar();
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(e => removeEventListener(e, primeiro));
    };
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(e => addEventListener(e, primeiro, { passive: true }));
  }
})();
