async function revisar() {
  const respuesta = await fetch('/api/salud', { cache: 'no-store' }).catch(() => null);
  if (respuesta?.ok) {
    location.replace('/');
    return;
  }
  setTimeout(revisar, 3000);
}

setTimeout(revisar, 3000);
