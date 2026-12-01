// Avisa o Studio da altura do conteúdo para o quadro crescer junto (sem barra de rolagem dupla).
(function(){
  if (window.parent === window) return;
  var last = 0;
  function send(){ var h = document.documentElement.scrollHeight; if (Math.abs(h-last) > 2){ last = h; parent.postMessage({ estudio: "altura", h: h }, location.origin); } }
  new ResizeObserver(send).observe(document.body);
  addEventListener("load", send);
})();
