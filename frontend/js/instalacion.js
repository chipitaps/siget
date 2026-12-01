let evento = null;

window.addEventListener('beforeinstallprompt', (nuevo) => {
  nuevo.preventDefault();
  evento = nuevo;
});

window.addEventListener('appinstalled', () => {
  evento = null;
});

export const instalacion = {
  disponible: () => evento !== null,
  async pedir() {
    if (!evento) {
      return;
    }
    await evento.prompt();
    evento = null;
  },
};
