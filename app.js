const carte = L.map('carte').setView([9.75, 2.75], 8);
L.control.scale({ imperial: false }).addTo(carte);

// Fonds en ligne
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(carte);
const satellite = L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 18, attribution: 'Images &copy; Esri et ses fournisseurs' });

// L'API Flask écoute sur le port 5000 ; ailleurs (GitHub Pages), on lit le fichier
const AVEC_API = location.port === '5000';
const COULEURS = { 'Fonctionnel': '#2a7f8e', 'Fonctionnel, à réparer': '#e6b800',
                   'Non fonctionnel': '#c0392b', 'Abandonné': '#5b6470' };
const SEUIL = 30;          // en dessous, le taux n'est pas fiable
const GRIS = '#c9ced4';
const CLASSES = [
  { min: 75, couleur: '#1f6673', texte: '75 % et plus' },
  { min: 60, couleur: '#72b0ba', texte: '60 à moins de 75 %' },
  { min: 0,  couleur: '#d6e9ec', texte: 'moins de 60 %' }
];
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const filtre = document.getElementById('filtre');
const compteur = document.getElementById('compteur');

async function lire(url) {
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(url + ' : erreur ' + reponse.status);
  return reponse.json();
}

function bulle(p) {
  const div = document.createElement('div');
  const titre = document.createElement('strong');
  titre.textContent = p.type_ouvrage + ', ' + p.arrondissement;
  const detail = document.createElement('div');
  detail.textContent = p.commune + ' | ' + p.etat + ' (relevé du ' + p.date_releve + ')';
  div.append(titre, detail);
  return div;
}

const info = L.control({ position: 'topright' });
info.onAdd = function () {
  this.div = L.DomUtil.create('div', 'panneau');
  this.montrer();
  return this.div;
};
info.montrer = function (p) {
  this.div.textContent = p
    ? p.nom + ' : ' + p.nb_fonctionnels + ' points fonctionnels sur ' + p.nb_points +
      ' (' + nombre.format(p.taux_fonctionnel) + ' %)' +
      (p.nb_points < SEUIL ? ', effectif trop faible' : '')
    : 'Survolez ou touchez une commune';
};
info.addTo(carte);

const legende = L.control({ position: 'bottomright' });
legende.onAdd = function () {
  const div = L.DomUtil.create('div', 'legende');
  const lignes = [...CLASSES, { couleur: GRIS, texte: 'moins de ' + SEUIL + ' points relevés' }];
  div.innerHTML = '<strong>Points d’eau fonctionnels</strong><br>' +
    lignes.map(c => '<i style="background:' + c.couleur + '"></i>' + c.texte).join('<br>') +
    '<br>Source : WPdx, relevés 2014-2015';
  return div;
};
legende.addTo(carte);

const grappes = L.markerClusterGroup().addTo(carte);
let tous;             // version statique : le fichier complet
let demande = 0;      // ignore une réponse arrivée après un nouveau choix

async function actualiser() {
  const numero = ++demande;
  let donnees;
  if (AVEC_API) {
    const question = new URLSearchParams();
    if (filtre.value) question.set('etat', filtre.value);
    donnees = await lire('/api/points?' + question);
  } else {
    tous = tous || await lire('data/points_eau_borgou.geojson');
    donnees = tous;
  }
  if (numero !== demande) return;
  const points = L.geoJSON(donnees, {
    filter: e => !filtre.value || e.properties.etat === filtre.value,
    pointToLayer: (e, latlng) => L.circleMarker(latlng, {
      radius: 6, weight: 1, color: '#ffffff', fillOpacity: 0.9,
      fillColor: COULEURS[e.properties.etat]
    }),
    onEachFeature: (e, couche) => couche.bindPopup(() => bulle(e.properties))
  });
  grappes.clearLayers();
  grappes.addLayers(points.getLayers());
  compteur.textContent = nombre.format(points.getLayers().length) + ' points d’eau';
}

async function demarrer() {
  const communes = L.geoJSON(await lire('data/communes_borgou_indicateurs.geojson'), {
    style: ({ properties: p }) => ({
      color: '#ffffff', weight: 2, fillOpacity: 0.7,
      fillColor: p.nb_points < SEUIL ? GRIS
        : CLASSES.find(c => p.taux_fonctionnel >= c.min).couleur
    }),
    onEachFeature: (entite, couche) => couche.on({
      mouseover: () => {
        couche.setStyle({ color: '#e07a2e', weight: 4 });
        couche.bringToFront();
        info.montrer(entite.properties);
      },
      mouseout: () => { communes.resetStyle(couche); info.montrer(); },
      click: () => { info.montrer(entite.properties); carte.fitBounds(couche.getBounds()); }
    })
  }).addTo(carte);
  carte.fitBounds(communes.getBounds());
  L.control.layers({ 'OpenStreetMap': osm, 'Satellite': satellite },
    { 'Communes': communes, 'Points d’eau': grappes }, { position: 'topleft' }).addTo(carte);
  await actualiser();
}

const signaler = erreur => { compteur.textContent = 'Chargement impossible. ' + erreur.message; };
filtre.addEventListener('change', () => actualiser().catch(signaler));
demarrer().catch(signaler);
