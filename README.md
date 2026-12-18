# YouTube SmartSkip

> 🇬🇧 **[Read documentation in English](README.en.md)** · 📄 Instructions IA : **[Français](AI_INSTRUCTIONS.md)** | **[English](AI_INSTRUCTIONS.en.md)**

SmartSkip est une extension de navigateur (Manifest V3) qui permet de regarder **uniquement les passages pertinents** d’une vidéo YouTube directement dans le lecteur natif, à partir d’un simple lien partageable (`#keep=` ou `#skip=`) généré avec l’assistant IA de ton choix (ChatGPT, Claude, Gemini, modèle local…) ou composé à la main.

- **100 % local et sans serveur** : aucune clé API, aucun compte, aucune télémétrie, aucune dépendance externe.
- **Indépendant du fournisseur d’IA** : extrait en 1 clic la transcription horodatée (avec titre, URL, durée et chapitres) prête à coller dans n’importe quelle IA.
- **Lecteur YouTube natif préservé** : conserve la qualité vidéo, la vitesse de lecture, les sous-titres, le mode cinéma, le plein écran et la coexistence avec SponsorBlock.

---

## 1. Installation et mise à jour (Brave / Chrome / Edge)

### Depuis une archive publiée (recommandé pour l’utilisateur)
1. Télécharge `youtube-smartskip-extension.zip` depuis la section **Releases** du dépôt GitHub, puis extrais-le dans un dossier permanent sur ton ordinateur (`manifest.json` doit se trouver à la racine de ce dossier).
2. Ouvre `brave://extensions` (ou `chrome://extensions`, `edge://extensions`) et active **Mode développeur** en haut à droite.
3. Clique sur **Charger l’extension non empaquetée** et sélectionne le dossier extrait.
4. Actualise (`F5`) tes onglets YouTube déjà ouverts. Tu peux épingler SmartSkip dans la barre d’extensions pour accéder rapidement à sa popup.

### Depuis le code source
1. Clone ou télécharge le dépôt, puis lance `npm run build` avec Node.js pour générer le dossier `dist` (tu peux aussi charger directement le dossier `src`).
2. Charge le dossier `dist` via **Charger l’extension non empaquetée**.

### Mise à jour
Remplace les fichiers dans le **même dossier** (ou recompile `dist` avec `npm run build`), clique sur **Actualiser / Recharger** (`↻`) sur la carte **YouTube SmartSkip** dans la page des extensions, puis rafraîchis ton onglet YouTube (`F5`). Conserver le même dossier préserve l’identifiant local de l’extension et tes réglages enregistrés.

---

## 2. Configurer ton assistant IA (première utilisation)

SmartSkip sépare volontairement le moteur de lecture de tes préférences personnelles : c’est ton assistant IA qui choisit les passages selon tes goûts et renvoie un lien cliquable SmartSkip.

Par défaut, le bouton de copie place la phrase courte `Analyse avec smartskip` au-dessus des métadonnées et de la transcription. Pour que ton IA connaisse le format `#keep=` attendu dès ce court déclencheur :

1. **IA avec mémoire à long terme (ChatGPT, Claude, Gemini…)** : envoie une seule fois le contenu de [AI_INSTRUCTIONS.md](AI_INSTRUCTIONS.md) à ton assistant. Il mémorisera le protocole (3 liens cliquables `Essentiel`, `Approfondi`, `Intégral` en tête de réponse) et vérifiera son format sur un exemple. Tu peux ensuite lui préciser tes centres d’intérêt personnels (ou le laisser retenir par défaut les faits, démonstrations et conclusions clés).
2. **Projet dédié / Custom Instructions / GPT / Gem** : colle les règles de [AI_INSTRUCTIONS.md](AI_INSTRUCTIONS.md) dans les instructions système de ton projet ou espace dédié.
3. **IA sans mémoire ou modèle local (Ollama, etc.)** : joins [AI_INSTRUCTIONS.md](AI_INSTRUCTIONS.md) en début de session, ou personnalise directement le champ **Texte du prompt** dans les paramètres de SmartSkip pour y glisser ta consigne préférée.

Une fois configuré, ton parcours quotidien tient en deux gestes :
1. Clique sur le **bouton de copie SmartSkip** sous la vidéo YouTube.
2. Colle (`Ctrl+V`) dans ton IA, puis clique sur le lien `Essentiel` ou `Approfondi` généré.

### Aller plus loin : adapter la sélection à ton niveau réel (sans spoiler)

Si tu utilises régulièrement une IA dotée d’une mémoire ou d’un historique de discussions, tu peux lui envoyer ce court prompt complémentaire une seule fois pour qu’elle filtre les vidéos selon **ce que tu sais déjà** :

```text
En complément de mes règles SmartSkip (garde toujours les 3 liens cliquables complets en tête de réponse), appuie-toi sur ta mémoire et nos échanges passés pour adapter chaque sélection à mon niveau réel :
- Écarte les rappels et explications de base sur les sujets que je maîtrise déjà.
- Garde dans « Essentiel » uniquement les informations réellement neuves, les mesures concrètes ou les angles inédits pour moi.
- Place dans « Approfondi » les passages sur des notions que je connais déjà en partie mais qui permettent ici de creuser ou d’affiner ma compréhension.
- Juste sous les 3 liens, indique brièvement et SANS SPOILER (sans dévoiler les conclusions, chiffres finaux ni révélations de la vidéo) ce que tu as écarté car déjà maîtrisé, ce que tu as gardé pour approfondir, et préviens-moi franchement si la vidéo entière ne m’apprendra rien de nouveau.
```

---

## 3. Copie de transcription en 1 clic et réglages

### Emplacements de copie
Sur les pages `/watch` de YouTube desktop, SmartSkip ajoute :
- un **bouton rond avec icône de copie** directement à droite des boutons **J’aime / Je n’aime pas** (s’adapte automatiquement aux dimensions natives de la barre d’actions) ;
- un bouton **Copier** dans la barre d’onglets **Chapitres / Transcription** (ou dans l’en-tête du panneau lorsque la vidéo n’a pas de chapitres) ;
- un bouton **Copier la transcription** dans la description développée ;
- un bouton **Copier la transcription** dans la popup de l’extension.

![Bouton de copie rapide SmartSkip à droite de J’aime / Je n’aime pas](docs/images/copy-button.png)

### Fonctionnement de l’extraction
- **Ouverture et fermeture automatiques** : si la transcription n’était pas ouverte, un clic sur le bouton rapide l’ouvre, attend la stabilisation des segments chargés par YouTube, copie l’ensemble, puis referme le panneau latéral afin de ne pas décaler la mise en page. *(Si YouTube met plus de 5 secondes à répondre et que le navigateur expire l’autorisation temporaire du presse-papiers, le bouton passe à l’état « prêt » et un second clic copie instantanément le texte préparé.)*
- **En-tête enrichi** : le texte copié regroupe le prompt (si activé), `Titre`, `URL`, `Durée`, la liste des `Chapitres` du créateur lorsqu’elle est présente sur la page, puis la transcription horodatée nettoyée.
- **Robustesse multilingue et navigation** : détection structurelle du panneau YouTube (`target-id`) complétée par les libellés `FR / EN / ES / DE / IT / PT / NL`, protection contre la copie d’une transcription appartenant à la vidéo précédente lors des changements de vidéo internes à YouTube, rafraîchissement automatique du cache si tu changes la langue de transcription dans le panneau ouvert, et cycle de contrôle supplémentaire sur le chargement progressif des vidéos longues. *La disponibilité et l’intégralité de la transcription restent dépendantes de ce que YouTube fournit dans la page.*

### Les 5 réglages (popup et menu profil YouTube)
Tous les réglages sont partagés localement dans le profil du navigateur (`chrome.storage.local`) et modifiables depuis la **popup** de l’extension comme depuis l’entrée **Smartskip** ajoutée au **menu du profil YouTube** (clic sur ton avatar en haut à droite) :

![Entrée Smartskip dans le menu du profil YouTube](docs/images/profile-menu.png)

| Réglage | Défaut | Rôle |
| --- | --- | --- |
| **Lecture SmartSkip** | Activé | Active ou suspend les sauts automatiques sur les liens `#keep` et `#skip` (les fonctions de copie restent utilisables même si la lecture auto est coupée). |
| **Boutons de copie sur YouTube** | Activé | Affiche ou masque les boutons de copie de transcription injectés dans la page YouTube. |
| **Copier le prompt avec la transcription** + **Texte du prompt** | Activé (`Analyse avec smartskip`) | Ajoute ton instruction personnalisée tout en haut du texte copié (jusqu’à 500 caractères). |
| **Repères sur la timeline YouTube** | Activé | Affiche les segments retenus en surbrillance sur la barre de progression native avec infobulle au survol. |
| **Journaux de débogage** | Désactivé | Affiche les traces techniques `[SmartSkip]` dans la console du navigateur. |

---

## 4. Essai rapide, contrôles de lecture et raccourcis clavier

### Exemple concret (vidéo Numerama)
- [Regarder les passages sélectionnés — 7 min 20 s](https://www.youtube.com/watch?v=uw99Hi-zRds#keep=404-634,1241-1451)
- [Ouvrir la vidéo intégrale](https://www.youtube.com/watch?v=uw99Hi-zRds)

Sur cette vidéo de **34:25**, SmartSkip démarre à **6:44**, saute automatiquement de **10:34** à **20:41**, puis met en pause à **24:11** (**7:20** retenues, soit **78,7 %** économisés).

### Panneau sous la vidéo et bandeau en plein écran
- **Panneau `#smartskip-panel`** (affiché uniquement lorsqu’une sélection est présente) : indique l’état (`Actif`, `Lecture intégrale`, `Terminé`, `Publicité`), le rapport `durée sélectionnée / durée totale · % économisés`, le numéro du passage courant et le temps sélectionné restant. Les boutons **Vidéo intégrale / Réactiver la sélection**, **Précédent**, **Suivant**, **Rejouer** et le menu déroulant **Passages** pilotent directement le lecteur natif.
- **Navigation libre intuitive** : un clic ou déplacement manuel sur la barre de progression vers une zone exclue bascule automatiquement en **Lecture intégrale** sans te ramener de force en arrière ; un déplacement à l’intérieur d’un passage retenu conserve le filtrage actif.
- **Bandeau de saut (~1,5 s)** : lors d’un saut automatique ou d’un changement de passage, une pilule discrète centrée en haut de la vidéo (`SmartSkip → 20:41 · Passage 2/2`) confirme le saut, y compris en mode cinéma et en plein écran, sans masquer les sous-titres ni les notifications SponsorBlock.

### Raccourcis clavier (compatibles AZERTY / QWERTY et Plein écran)

| Raccourci | Action |
| --- | --- |
| `Alt + Maj + →` | Aller au passage sélectionné suivant |
| `Alt + Maj + ←` | Revenir au passage sélectionné précédent |
| `Alt + Maj + S` | Basculer entre **Vidéo intégrale** et **Sélection active** |

Ces raccourcis ignorent `AltGr` (`Ctrl + Alt` sous Windows), se désactivent dans les champs de saisie et n’entrent en conflit ni avec les raccourcis natifs de YouTube (`J`, `K`, `L`, `←`, `→`, `0-9`), ni avec ceux du navigateur, ni avec SponsorBlock.

---

## 5. Format des liens et import intelligent

| Format accepté | Comportement |
| --- | --- |
| `https://www.youtube.com/watch?v=VIDEO_ID#keep=404-634,1241-1451` | **Format recommandé.** Conserve uniquement les plages listées. Le fragment `#` reste côté navigateur lors de la requête HTTP. |
| `https://www.youtube.com/watch?v=VIDEO_ID#skip=0-60,450-500` | Exclut les plages indiquées et lit tout le reste de la vidéo. |
| `https://www.youtube.com/watch?v=VIDEO_ID&keep=404-634,1241-1451` | Variante en paramètre de requête pour les applications qui suppriment `#`. YouTube reçoit alors le paramètre et peut nettoyer l’URL après chargement. |
| `https://youtu.be/VIDEO_ID#keep=404-634` et `https://m.youtube.com/watch?v=VIDEO_ID#keep=404-634` | Acceptés à l’import et normalisés vers une URL canonique `/watch`. |

### Syntaxe des intervalles et import dans la popup
- **Unités acceptées** : secondes entières ou décimales jusqu’à la milliseconde (`0-15.5,31.25-40`), `mm:ss` (`04:06-07:56`) et `hh:mm:ss` (`1:02:00-1:03:00`). Chaque champ après `:` comporte deux chiffres (`00` à `59`). SmartSkip normalise automatiquement les liens générés en secondes.
- **Tolérance aux formats IA** : les virgules encodées (`%2C`), les espaces autour des séparateurs et les tirets typographiques courts ou longs (`-`, `–`, `—`, ex. `04:06 - 07:56, 09:04 – 11:05`) sont acceptés.
- **Import intelligent (popup)** : le champ **Importer une sélection** accepte indifféremment des plages brutes (`12-35, 04:06-07:56`), un fragment `#keep=...` ou `skip=...`, une URL YouTube complète, ou directement une ligne Markdown copiée telle quelle depuis la réponse d’une IA (`- [Essentiel](https://www.youtube.com/watch?v=...) — 4 min 48 s`).
- **Règles de validation** : le fragment `#` est prioritaire sur la query string ; un seul mode (`keep` ou `skip`) par source ; intervalles `[début, fin)` triés, fusionnés s’ils se touchent ou se chevauchent, et bornés à la durée réelle de la vidéo ; maximum de **100 plages** et **4 096 caractères**. En cas d’intervalle malformé ou hors durée, la vidéo reste lisible intégralement sans bloquer le lecteur.
- **Mémoire de navigation** : si YouTube efface `#keep` de la barre d’adresse après le chargement, SmartSkip conserve la sélection pour l’entrée d’historique courante (jusqu’à 64 entrées en mémoire vive) et tente jusqu’à deux fois de rétablir le fragment pour supporter l’actualisation (`F5`).

---

## 6. Coexistence avec SponsorBlock et les publicités

- **SponsorBlock** peut rester activé sans réglage particulier : un saut SponsorBlock à l’intérieur d’un passage conservé se poursuit normalement ; s’il tombe dans une zone exclue par SmartSkip, SmartSkip enchaîne vers le prochain passage retenu ; s’il dépasse la fin du dernier passage, le lecteur se met en pause sans revenir en arrière. Une protection anti-boucle (`SeekGuard`) rétablit automatiquement la lecture intégrale si un outil tiers repousse de façon répétée le lecteur au même endroit.
- **Publicités vidéo** : SmartSkip suspend ses sauts, son bandeau et ses repères tant que YouTube signale une publicité en cours (`.ad-showing` / `.ad-interrupting`), puis reprend la sélection dès le retour de la vidéo principale.

---

## 7. Confidentialité, permissions et mentions importantes

### Permissions Manifest V3 minimales
- `storage` : enregistre uniquement tes réglages locaux (`enabled`, `copyButtons`, `timeline`, `includePrompt`, `promptText`, `debug`) dans `chrome.storage.local`.
- `clipboardWrite` : permet d’écrire dans le presse-papiers **uniquement** lorsque tu cliques sur un bouton de copie. SmartSkip ne demande **aucune** permission de lecture du presse-papiers.
- `content_scripts` limités à `https://www.youtube.com/*` et `https://youtube.com/*` (monde isolé de l’extension, aucun accès aux cookies ni aux sites tiers comme ChatGPT).

### Circulation des données et bonnes pratiques
- **Aucune transmission automatique** : SmartSkip n’envoie aucune donnée sur Internet, ne collecte aucun historique persistant et n’appelle aucune API externe.
- **Presse-papiers système** : le texte copié transite par le presse-papiers de ton système d’exploitation (pense à ses éventuelles fonctions d’historique ou de synchronisation multi-appareils).
- **Préférence pour `#keep=`** : privilégie les liens avec `#keep=` plutôt que `&keep=` afin que les intervalles restent dans le fragment local du navigateur et ne soient pas transmis dans la requête HTTP vers YouTube.
- **Vidéos non répertoriées ou privées** : la copie inclut le titre, l’URL, les chapitres et la transcription. Évite de coller ces données dans un service d’IA externe si la vidéo contient des informations confidentielles ou non publiques.
- **Indépendance** : YouTube SmartSkip est un projet open source indépendant distribué sous licence [MIT](LICENSE). Il n’est ni affilié, ni approuvé, ni sponsorisé par YouTube ou Google LLC. Chaque utilisateur demeure responsable du respect des droits d’auteur et des conditions d’utilisation applicables aux contenus qu’il copie ou partage.

---

## 8. Développement, architecture et tests

Le projet est écrit en JavaScript natif sans framework ni dépendance `npm`. Testé avec **Node.js 24+**.

```bash
npm test          # Exécute les 23 tests automatisés (node --test)
npm run build     # Nettoie dist/ et assemble l'extension prête à charger
npm run dev       # Recompile dist/ à chaque modification dans src/
npm run package   # Lance les tests, compile dist/ et génère les archives ZIP dans release/
```

| Chemin | Responsabilité |
| --- | --- |
| `src/manifest.json` | Déclaration Manifest V3, permissions minimales et cibles YouTube desktop |
| `src/links.js` | Validation, conversion horaires (`s`, `mm:ss`, `hh:mm:ss`), import intelligent et génération d’URL |
| `src/selection.js` | Moteur de décision des sauts, progression, reprise et protection anti-boucle (`SeekGuard`) |
| `src/content.js` | Synchronisation avec le lecteur YouTube, navigation SPA, raccourcis clavier et messagerie popup |
| `src/view.js` & `src/timeline.css` | Panneau sous le lecteur, bandeau de saut, repères sur la timeline native et thèmes clair/sombre |
| `src/transcript.js` | Boutons de copie, ouverture/extraction horodatée, chapitres et modale de réglages du menu profil |
| `src/popup.*` | Interface de la popup, statut de l’onglet, import rapide et paramètres |
| `test/*.test.mjs` | Suites de tests unitaires et d’intégration simulée (liens, sélection, contrôleur, transcription) |
| `scripts/` | Scripts Node.js de construction (`build.mjs`) et d’empaquetage ZIP (`package.mjs`) |

### Limites connues
- Cible **Chromium 120+** (Brave, Chrome, Edge) sur les pages `/watch` de YouTube desktop. Les Shorts, lecteurs embarqués (`embed`), YouTube mobile et diffusions en direct à durée variable ne sont pas pris en charge par le moteur de sélection.
- La détection des publicités et l’extraction des transcriptions reposent sur la structure DOM actuelle de YouTube et peuvent nécessiter des ajustements si YouTube modifie son interface.

---

## Licence

Distribué sous licence [MIT](LICENSE) — Copyright (c) 2026 KazuyaDirz.
