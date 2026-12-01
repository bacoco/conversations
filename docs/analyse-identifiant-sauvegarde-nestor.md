# Analyse — « Code de reprise » pour retrouver ses favoris et sa progression Nestor

Date : 2026-10-12. Statut : analyse, aucun code écrit. Périmètre : panneau Nestor
(`src/frontend/apps/conversations/src/features/prompt-toolkit/`), fork de
suitenumerique/conversations.

## 0. En bref

L'idée de Loic : l'utilisateur obtient un identifiant unique qui lui permet de retrouver ses
favoris et sa progression sur un autre poste ou après avoir vidé son navigateur ; s'il le perd,
personne ne peut le retrouver ; les conversations ne sont jamais gardées, seulement ses choix et
ses avis (pouces), qui servent à lui proposer des exemples plus proches de son métier.

Constats qui changent l'analyse (lus dans le code) :

1. **Les pouces ne sont stockés nulle part aujourd'hui.** `coach/feedback.ts` émet un
   événement DOM `prompt-coach-feedback` que personne n'écoute ; `components/CoachFeedback.tsx`
   garde la note dans un `useState` qui disparaît au démontage. Et ces pouces portent sur les
   analyses ou réécritures du coach (`target: 'analysis' | 'improvement' | 'session' |
   'generation'`), **pas sur des exemples**. La donnée « avis sur les exemples par métier »
   n'existe pas encore : il faut la créer avant de la sauvegarder.
2. **Du texte de demande est déjà stocké en local** : `prompt-coach-history` garde les
   80 premiers caractères de chaque demande analysée (60 au plus). Le code de production ne
   l'affiche nulle part (`weekRecap().best.excerpt` n'est appelé que par les tests).
3. **Le stockage local n'est pas cloisonné par compte** (constat O.7.10 de l'audit, toujours
   ouvert dans `docs/corrections-panneau-nestor.md`) : sur un poste partagé, le compte B voit
   les prompts et extraits du compte A. Un code de reprise gardé en local hériterait du même
   défaut, avec un risque plus grave : B pourrait lire **et écraser** la sauvegarde de A.
4. **« Mes prompts » et « Mon style » sont du texte libre écrit par l'utilisateur.** Les mettre
   dans la sauvegarde contredirait la promesse « on ne garde jamais ce que vous écrivez ».

Recommandation (détail en section 7) : d'abord cloisonner par compte et retirer l'extrait de
demande ; ensuite une **reprise sans serveur** (lien envoyé à soi-même par courriel, ou fichier) ;
le **service de stockage chiffré avec code de reprise** seulement après un pilote qui en montre
le besoin et après l'avis du DPO ; l'**amélioration collective** des exemples à partir des pouces,
à part, plus tard, avec sa propre information et sans lien avec le code.

---

## 1. Inventaire réel du stockage

Toutes les données passent par `zustand/middleware` `persist` ; aucun appel direct à
`localStorage` dans le panneau. Par défaut `persist` écrit dans **`localStorage`** (reste après
fermeture du navigateur, partagé par tous les comptes du même profil de navigateur).

| Donnée | Clé (stockage) | Fichier | Contenu de conversation / texte écrit ? | Dans la sauvegarde ? |
|---|---|---|---|---|
| Favoris de la bibliothèque (ids de modèles) | `prompt-library` (local) | `library/useLibraryStore.ts` | Non (ids) | **Oui** — c'est le cœur de « mes favoris » |
| Outils récents + outils épinglés (ids) | `nestor-tools-usage` (local) | `tools/useToolsUsageStore.ts` | Non | **Oui** (favoris) ; « récents » : optionnel |
| Progression du cours : leçons finies, étapes, scores de quiz, cartes et leur calendrier de révision, écrans mis en mémo, niveaux de compétence, points d'étape, test de niveau, objectif hebdo, dates de séance (200 max), exercice en attente | `prompt-course-progress` (local) | `learn/useLearnProgressStore.ts` | Non (ids, scores, dates) | **Oui** ; dates de séance à **réduire** (nombre par semaine plutôt qu'horodatages) |
| Points, compteurs, badges | `prompt-rewards` (local) | `rewards/useRewardsStore.ts` | Non | **Oui** |
| Profil : métier (`{id, label}` d'une catégorie de la bibliothèque) + « je débute » | `prompt-profile` (local) | `stores/useProfileStore.ts` | Non, mais c'est du **profilage** (voir §4) | **Oui** |
| Préférences du coach : ton, longueur, questions d'abord, liste de contrôle, coach au fil de l'eau, public habituel, conseils écartés, date de la dernière question « utile ? » | `prompt-coach-prefs` (local) | `stores/useCoachPrefsStore.ts` | Non | **Oui** |
| Conseils « À retenir » déjà montrés (compteurs) | `nestor-coach-tips` (local) | `stores/useCoachTipsStore.ts` | Non | Oui (confort) |
| Historique des analyses : **extrait de 80 caractères de la demande**, note, notes par compétence, date, type de demande, rang dans la conversation | `prompt-coach-history` (local) | `stores/useCoachHistoryStore.ts` | **Oui : début du texte de la demande** | **Non pour l'extrait** (à supprimer, y compris en local) ; notes/compétences/type/date : oui si l'on veut garder la courbe de progrès |
| « Mes prompts » (titre + texte complet) | `prompt-my-prompts` (local) | `library/useMyPromptsStore.ts` | **Oui : texte libre complet** | **Non** par défaut (déjà exportable en fichier `.json` dans la bibliothèque) — question ouverte |
| « Mon style rédactionnel » (description générée par Albert à partir de textes collés, modifiable) | `prompt-my-style` (local) | `stores/useMyStyleStore.ts` | **Oui : texte libre** dérivé des écrits de l'agent | **Non** par défaut — question ouverte |
| État d'affichage du panneau : ouvert, section, mode du coach, largeur, accueil vu | `prompt-toolkit` (local, `partialize`) | `stores/usePromptToolkitStore.ts` | Non | Non (propre à l'écran ; au plus « accueil déjà vu ») |
| Fil du coach par conversation (notes, conseils, demande proposée) | `nestor-coach-thread` (**session**) | `stores/useCoachThreadStore.ts` | **Oui** (conseils et demandes proposées, id de conversation) | **Non** |
| Transcription d'enregistrement + propriétaire | `nestor-recorder` (**session**, réclamée par compte) | `speech/useRecorderStore.ts` | **Oui** | **Non** |
| Conversation avec Nestor, remplissage guidé, tâche en cours | mémoire seulement (exclu par `partialize`) | `stores/usePromptToolkitStore.ts` | Oui | Non (déjà non persisté) |
| Copie de la conversation de l'Assistant | mémoire seulement | `stores/useMainConversationStore.ts` | Oui | Non |
| Pouces (haut / bas) | **nulle part** (événement DOM sans écouteur) | `coach/feedback.ts`, `components/CoachFeedback.tsx` | Non (cible, note, score) | À **créer** (voir §5) |

Autres remarques utiles pour un format de sauvegarde :

- `useLearnProgressStore` et `useRewardsStore` sont persistés **sans `version` ni migration**
  (audit O.7, hygiène) : un fichier de sauvegarde doit porter son propre numéro de format et une
  correspondance par magasin, sinon une sauvegarde ancienne cassera une version future.
- Le seul cloisonnement par compte existant est celui de l'enregistreur
  (`claim(user.id)` appelé dans `components/RightPanel.tsx`) : le même mécanisme, généralisé,
  est le préalable de tout le reste.
- Volume utile une fois l'extrait et les textes libres retirés : quelques Ko (ids, petits
  nombres). Compressé, cela tient dans un lien, ce qui rend possible une reprise sans serveur.

---

## 2. Options d'architecture

### (a) Sans serveur : la sauvegarde voyage avec l'utilisateur

La sauvegarde (données ci-dessus, compressées) est remise à l'utilisateur sous l'une de ces formes :

- **lien de reprise** : `https://…/#nestor-reprise=<données compressées>` ; le fragment `#…`
  n'est jamais envoyé au serveur. Le mécanisme existe déjà pour le partage de prompt
  (`library/templateVars.ts`, `takeSharedPrompt` dans `usePromptToolkitStore.ts`). L'agent se
  l'envoie par courriel en un clic (bouton qui ouvre sa messagerie avec le message prérempli) ;
- **fichier** à télécharger, puis à rouvrir (comme l'export de « Mes prompts ») ;
- QR code : utile seulement pour passer à un téléphone ; peu utile poste à poste. À ne pas mettre
  en avant.

C'est une **photo** à un instant donné, pas une synchronisation : on reprend là où on en était
au moment de l'envoi. Ce qui suit doit être réenvoyé (bouton « Mettre à jour mon lien »).

### (b) Petit service de stockage séparé, clé = code de reprise

Un service propre au panneau, derrière le même nginx que le relais Albert, garde un blob
**chiffré dans le navigateur** sous une clé dérivée du code (détail §3). Le navigateur
enregistre automatiquement (après chaque changement, regroupé) ; sur un autre poste, le lien de
reprise contient le code, et la progression est vivante (vraie synchronisation).

Réalisation possible :

- un conteneur minimal (quelques centaines de lignes, SQLite ou petite base dédiée) avec trois
  routes : lire, écrire, effacer ; ou, plus frugal, le module WebDAV de nginx (`PUT/GET/DELETE`
  sur des fichiers), sans durée de conservation automatique ni contrôle d'écriture fin ;
- protégé par le même `auth_request` que le relais (`/albert/_auth` → `GET /api/v1.0/users/me/`
  du backend, en lecture seule, **sans modifier le backend**) : seuls les agents connectés
  écrivent, ce qui coupe l'abus anonyme ; plus `limit_req` et une taille maximale (ex. 64 Ko).

Coût réel : l'image `frontend` est aujourd'hui **sans état** (fichiers statiques + relais).
Ce choix lui ajoute un volume, des sauvegardes, une purge, une supervision : on passe d'un
add-in à un petit service d'hébergement de données, avec un traitement de données personnelles
en plus (§4).

### (c) Stockage dans le backend Django de l'Assistant, lié au compte

Un modèle « préférences Nestor » (champ JSON) rattaché à l'utilisateur, deux routes API.
Techniquement le plus simple et le plus naturel pour l'équipe amont (c'est ainsi que les
applications de La Suite gardent des préférences), et le meilleur pour un novice : **rien à
garder**, on retrouve tout en se connectant, le poste partagé est réglé par le compte.

Hors consigne : il faut modifier le backend (modèle, migration, API, tests, revue amont) et le
lier à l'identité contredit la promesse de Loic « on ne pourra jamais vous identifier ». À garder
en tête comme la forme que la DINUM demanderait probablement pour une PR amont.

Variante (b') à signaler : le service séparé de (b) range les données **sous l'identifiant du
compte** (lu via `/users/me`) au lieu d'un code. Pas de code à garder, backend non modifié, mais
les données sont rattachées à l'identité : même renoncement à l'anonymat que (c), avec la
complexité de (b). Peu d'intérêt, sauf si Loic renonce à l'anonymat sans vouloir toucher au backend.

### Comparaison

| Critère | (a) Sans serveur | (b) Service séparé + code | (c) Backend lié au compte |
|---|---|---|---|
| Front-only, backend intact | **Oui** | Front + un service ; backend intact (lecture seule de `/users/me` déjà utilisée par le relais) | **Non** |
| Coût de réalisation | ~3-4 j | ~8-12 j + exploitation durable | ~5-7 j + revue amont |
| Exploitation | Aucune | Volume, sauvegarde, purge, supervision | Celle de l'Assistant |
| Sécurité | Le lien est un secret porteur **en clair** (données lisibles par qui l'obtient : boîte mail, historique) ; données peu sensibles une fois les textes exclus | Chiffré côté client ; le code est un secret porteur (lecture + écrasement) | Celle du compte (SSO) |
| RGPD | Pas de stockage côté opérateur : traitement minimal (données chez l'agent) | **Nouveau traitement** de données pseudonymes, registre, durée, journaux | Extension du traitement existant de l'Assistant |
| Acceptabilité amont (DINUM) | **Bonne** (même nature que l'export de « Mes prompts ») | **Faible** (un service de données dans le conteneur front) | Bonne sur le fond, mais c'est une PR backend |
| UX novice | Un clic pour envoyer, un clic pour reprendre ; mais il faut **penser à mettre à jour** | Un clic pour créer, puis automatique ; mais un **code à ne pas perdre** | **Rien à faire** |
| Promesse « on ne peut pas vous retrouver » | Vraie (rien chez nous) | Presque vraie (voir journaux, §4) | Fausse |

---

## 3. Format du code de reprise (option b)

**Le code est un secret porteur** : qui le possède lit, écrase et efface les données. Il doit
donc être impossible à deviner, et ne jamais circuler en clair vers le serveur.

### Entropie

- **Phrase courte façon « renard-violet-boussole-42 »** : 3 mots pris dans ~2 000 et un nombre à
  2 chiffres ≈ 40 bits. Insuffisant. En ligne, l'attaquant n'a pas besoin de viser une personne :
  avec 100 000 codes en service, il lui faut en moyenne ~2^40 / 10^5 ≈ 11 millions d'essais pour
  en toucher un, soit quelques heures avec des adresses multiples malgré une limite de débit.
  Hors ligne (base volée), c'est immédiat : la clé ne peut pas être salée par utilisateur, puisque
  le code est la seule entrée.
- **Cible : 128 bits aléatoires** (`crypto.getRandomValues`). UUID v4 = 122 bits, acceptable mais
  peu lisible.
- Comme l'agent **ne tape jamais le code** (il voyage dans un lien ou un fichier), sa longueur ne
  coûte rien. Pour ceux qui veulent l'écrire sur papier, l'afficher en **12 mots français**
  (liste BIP-39 française de 2 048 mots, 11 bits/mot, avec somme de contrôle qui détecte une
  faute de recopie). La saisie manuelle reste un recours caché, pas le parcours normal.

### Chiffrement côté client

```
S  = 128 bits aléatoires (le code)
L  = HKDF-SHA256(S, "nestor-lookup")   -> envoyé dans un en-tête, jamais dans l'URL
K  = HKDF-SHA256(S, "nestor-enc")      -> ne quitte jamais le navigateur
serveur : stocke SHA-256(L) -> AES-256-GCM_K({format, maj, données}) + date du dernier accès (au jour)
```

- Le serveur ne voit ni `S`, ni `K`, ni les données en clair ; s'il fuit, la base ne permet ni
  de lire ni d'écrire (il ne garde que l'empreinte de `L`).
- 128 bits rendent inutile une dérivation lente (Argon2/PBKDF2) ; elle redeviendrait
  indispensable si l'on choisissait un code court.
- WebCrypto exige HTTPS (c'est le cas) ; réponse identique pour « code inconnu » et « vide » ;
  aucune liste ; `limit_req` contre l'abus plus que contre la devinette ; tailles arrondies par
  paliers pour ne pas trahir le volume d'activité.
- Mettre `L` dans un en-tête et `access_log off` sur cette route : un code ou une clé dans l'URL
  finit dans les journaux de nginx **et de l'ingress**, que le panneau ne maîtrise pas.

### Rotation, suppression, conflits

- « Changer de code » : nouveau `S`, réécriture, effacement de l'ancien.
- « Tout effacer » : suppression immédiate côté serveur avec le code ; purge automatique après
  N mois sans accès (ex. 12 — à valider).
- Conflits entre deux postes : fusion simple par type de donnée (union des favoris et des leçons
  finies, maximum des scores et niveaux, réglages du plus récent), pas de « dernier qui écrit
  gagne » global qui ferait perdre une leçon.
- **Sur le poste**, le code est gardé pour l'enregistrement automatique : il doit l'être **sous
  une clé propre au compte connecté** (préalable O.7.10) et un bouton « Oublier sur cet
  ordinateur » doit exister. Sinon, sur un poste partagé, le collègue suivant hérite du code.

---

## 4. RGPD / CNIL (points à faire valider par le DPO — pas d'avis juridique définitif)

- **Une donnée pseudonyme reste une donnée personnelle** tant qu'une ré-identification est
  raisonnablement possible (RGPD, considérant 26 ; lignes directrices du CEPD sur la
  pseudonymisation, 2025). Ici l'agent lui-même rattache le code à sa personne, et l'opérateur
  pourrait le faire par recoupement (voir journaux). Le chiffrement côté client réduit fortement
  le risque mais ne fait pas sortir, à coup sûr, les blobs du champ du RGPD. **À trancher par le
  DPO.**
- **Profilage léger** : métier + « je débute » + pouces servent à adapter le contenu. Ce n'est
  pas une décision automatisée produisant des effets juridiques (article 22) ; c'est du
  profilage au sens de l'article 4, soumis à information (article 13).
- **Sujet sensible propre au public** : la progression mesure des **compétences d'agents**.
  Engagement à écrire et tenir : jamais accessible à la hiérarchie, jamais agrégée par personne,
  jamais rattachée à l'identité. À vérifier avec le DPO s'il faut informer les instances
  représentatives du personnel.
- **Base légale** : pour une administration, probablement la mission d'intérêt public
  (article 6.1.e) plutôt que le consentement, difficile à tenir pour valide entre employeur et
  agent. Le caractère **volontaire** (rien n'est envoyé tant que l'agent n'a pas créé de code)
  reste un choix de produit, pas forcément la base légale. **À valider.**
- **Droits sans identification** : l'article 11 dit que le responsable n'a pas à garder de quoi
  identifier la personne ; elle exerce ses droits en apportant l'information qui permet de la
  retrouver, ici le code. Le parcours s'y prête bien : voir ce qui est gardé (dans le panneau),
  « Tout effacer », télécharger (portabilité).
- **Registre, durée, information** : (b) crée une ligne nouvelle au registre du responsable de
  traitement (le ministère qui déploie), une durée de conservation (proposition : 12 mois sans
  accès), une mention d'information dans le panneau et dans la politique de confidentialité de
  l'Assistant. Une AIPD ne paraît pas obligatoire (pas de données sensibles au sens de
  l'article 9, volume modeste), mais le contexte « évaluation d'agents » la rend prudente. **DPO.**
- **Hébergement** : le blob doit rester sur la même infrastructure que l'Assistant (pas
  d'hébergeur tiers), sinon un nouvel avis.
- **Ce que l'on peut écrire honnêtement** :
  - « Nous ne pouvons pas vous retrouver » : **vrai pour (a)**. Pour (b), presque : le serveur
    ne connaît ni le code ni le contenu, mais un accès passe par un agent connecté (contrôle
    `/users/me` côté backend, qui peut journaliser l'utilisateur et l'heure) et par l'ingress
    (adresse IP, heure). Un recoupement horaire entre ces journaux et ceux du service est
    possible en théorie. Il faut donc soit couper ces journaux (pas maîtrisé côté ingress), soit
    **ne pas promettre l'impossibilité** et dire plutôt : « Nous ne gardons aucun lien entre ce
    code et votre nom, et nous ne pouvons pas lire ce qu'il protège. »
  - « Si vous le perdez, personne ne peut vous le redonner » : **vrai** dans les deux cas, et
    c'est la phrase la plus importante.
  - « Vos conversations ne sont jamais gardées » : à formuler **« Nestor ne garde jamais vos
    conversations »**. L'Assistant, lui, garde l'historique des conversations dans son backend :
    une phrase générale serait fausse et tromperait l'agent.

---

## 5. Pouces → exemples par métier : deux usages à séparer

### 5.1 Personnalisation individuelle (chez l'agent)

- Créer la donnée : un pouce **sur un exemple** (modèle de la bibliothèque, exemple d'une
  leçon, version proposée par Nestor), rangé dans un petit magasin local
  `{ idExemple → +1 | −1, date }`, sans texte.
- Usage : classer la bibliothèque (le code range déjà la catégorie du métier en premier,
  `library/LibraryView.tsx`), éviter de reproposer un exemple écarté, et dire à Nestor « l'agent
  a trouvé peu utiles les exemples de tel genre » (même mécanisme que `profileRules()` qui
  transmet déjà le métier à Albert).
- Tout reste dans le navigateur ; ces pouces font partie de la sauvegarde (a) ou (b). **Aucune
  collecte centralisée.** C'est ce qu'il faut pour la promesse de Loic « vos avis servent à
  vous proposer des exemples plus orientés vers votre métier ».

### 5.2 Amélioration collective (chez l'équipe)

- Compter, tous agents confondus, les pouces par exemple et par métier pour **réécrire** les
  exemples mal notés. Cela suppose un envoi au serveur : c'est l'usage prévu par le commentaire
  de `coach/feedback.ts` (« a deployment can forward to its own endpoint »).
- Règles : envoi séparé, **sans le code de reprise** (sinon les compteurs deviennent un journal
  d'activité par personne), sans texte, seulement `(idExemple, métier, ±1, semaine)` ; seuils
  d'affichage (ne rien regarder sous ~10 votes) ; information distincte.
- **Opt-in ou opposition ?** Un traitement statistique sans identifiant peut se passer d'un
  consentement, mais pour la confiance d'un public novice, une case « Aider à améliorer les
  exemples » désactivée par défaut est plus défendable, au prix de peu de données. **Choix de
  Loic + DPO.**
- À placer **après** le reste : il n'apporte rien à l'agent lui-même, et c'est la partie qui
  demande le plus de garanties.

---

## 6. Parcours proposé (sans jargon, sans saisie)

Principes : rien ne s'affiche tant qu'on ne le demande pas ; une chose à la fois ; on ne tape
rien ; les mots sont ceux de l'agent (« code de reprise », jamais « identifiant », « jeton »,
« synchronisation », « chiffrement »).

1. **Où** : une ligne dans « Mon parcours » (à côté de « Gérer ma progression »,
   `learn/ManageProgressView.tsx`) : **« Retrouver ma progression sur un autre ordinateur »**.
   Pas sur l'accueil, pas à la première ouverture. Une proposition unique et discrète à la fin de
   la première leçon terminée reste une question ouverte (elle irait contre « rien d'affiché sans
   être demandé »).
2. **Écran 1 — ce qui est gardé** (une carte large, centrée) :
   - Gardé : vos favoris, votre avancée dans le cours, vos réglages, vos avis (pouces).
   - Jamais gardé : vos conversations, ce que vous écrivez.
   - Texte d'avertissement proposé (trois phrases) :

     > **Ce code est la seule clé de votre progression : si vous le perdez, personne ne pourra
     > vous le redonner, pas même l'équipe de l'Assistant.** Nestor garde seulement vos choix
     > (favoris, avancée, réglages) et vos avis, jamais vos conversations ni ce que vous écrivez.
     > Vos avis servent à vous montrer des exemples plus proches de votre métier.

   - Bouton : **« Créer mon code de reprise »** ; lien secondaire « Non merci ».
3. **Écran 2 — le garder** : « Votre code est prêt. Gardez-le maintenant. »
   - **« Me l'envoyer par courriel »** (ouvre la messagerie avec le lien prérempli ; c'est le
     geste le plus naturel pour un agent) ;
   - « Le télécharger » (un petit fichier) ;
   - replié : « Voir le code pour l'écrire » (12 mots).
   - L'activation attend que l'un de ces gestes soit fait, puis : « C'est fait : votre
     progression est gardée. »
4. **Sur un autre ordinateur** : l'agent ouvre le lien reçu ; le panneau s'ouvre sur une seule
   question : « Reprendre votre progression Nestor ? » — **« Reprendre »** / « Non merci ». Si le
   poste a déjà une progression, on fusionne sans rien perdre et on le dit en une ligne. Recours :
   « Reprendre avec mon fichier » (choisir un fichier) dans « Mon parcours ».
5. **Perte du code** : dans le même écran, « J'ai perdu mon code » → « Personne ne peut le
   retrouver. Si votre progression est encore sur cet ordinateur, créez un nouveau code : l'ancien
   ne servira plus. »
6. **Effacer / oublier** : « Tout effacer » (côté serveur et sur ce poste, avec confirmation) et
   « Oublier sur cet ordinateur » (pour un poste partagé).

En option (a), mêmes écrans ; l'écran 2 ajoute « Pensez à vous renvoyer le lien après une
nouvelle leçon » et un bouton « Mettre à jour mon lien » dans « Mon parcours ».

---

## 7. Risques, questions ouvertes, recommandation

### Risques

- **Novices et codes** : le public ciblé perdra des codes. Avec (b), la perte est définitive par
  construction ; c'est accepté par Loic, mais le support recevra des demandes « retrouvez ma
  progression » auxquelles il devra répondre non. Le courriel à soi-même atténue fortement.
- **Poste partagé** : sans cloisonnement par compte (O.7.10), le code gardé en local est
  transmis au collègue suivant, qui peut lire et écraser. **Bloquant** pour (b).
- **Promesse trop forte** : « on ne pourra jamais vous identifier » n'est pas exactement vrai
  en (b) (journaux backend/ingress) et « les discussions ne sont jamais sauvegardées » est faux
  pour l'Assistant lui-même. Les formulations du §4 évitent ce piège.
- **Lien en clair (a)** : le lien contient les données lisibles ; acceptable seulement parce que
  les textes libres sont exclus. Longueur à tester dans Outlook/Thunderbird et en `mailto:`
  (limites autour de 2 000 caractères chez certains clients) ; le fichier sert de recours.
- **Amont** : (b) a peu de chances d'être accepté par la DINUM dans le conteneur front ; si une
  PR amont est visée, (a) passe, et la vraie synchronisation prendrait plutôt la forme (c),
  négociée avec eux.
- **Compatibilité des formats** : stores sans version → une sauvegarde doit porter un format
  versionné et des migrations testées.

### Questions ouvertes pour Loic

1. **Anonymat ou simplicité ?** L'agent est déjà connecté. Rattacher la progression à son compte
   (c, ou b') supprime le code et le risque de perte. L'anonymat vaut-il ce prix pour un public
   novice ?
2. **Synchronisation vivante (b) ou reprise ponctuelle (a) ?** Combien d'agents changent
   réellement de poste ou vident leur navigateur ? Un pilote avec (a) donnerait la réponse avant
   de construire un service.
3. **« Mes prompts » et « Mon style » sont-ils des « favoris » ?** Ce sont des textes écrits par
   l'agent. Les inclure (chiffrés) casse la promesse « jamais ce que vous écrivez » ; les exclure
   laisse l'export de fichier existant.
4. **Retours collectifs** : veut-on vraiment réécrire les exemples à partir des pouces de tous ?
   Si oui, opt-in (« Aider à améliorer les exemples », décoché) ou simple information ?
5. **Qui est responsable de traitement et qui est le DPO à saisir** (Bercy pour le fork, DINUM
   pour l'amont) ? Durée de conservation : 12 mois sans accès vous convient-il ?

### Recommandation

**Option (a) d'abord, (b) seulement si le pilote le justifie, (c) à discuter avec la DINUM si
une PR amont est visée.** Découpage :

| Étape | Contenu | Estimation grossière |
|---|---|---|
| 0 — Préalables (utiles quoi qu'il arrive) | Cloisonner toutes les clés locales par compte et purger au changement de compte (O.7.10, mécanisme de `claim` généralisé) ; supprimer l'extrait de demande de `prompt-coach-history` ; versionner les stores sans version ; créer le magasin local des pouces sur les exemples | 2-3 j |
| 1 — Reprise sans serveur (a) | Format de sauvegarde versionné (favoris, progression, réglages, profil, pouces ; sans textes libres) ; « Me l'envoyer par courriel » (lien à fragment) et fichier ; écran « Reprendre ? » ; fusion sans perte ; tests ; textes FR/EN | 3-4 j |
| 2 — Personnalisation individuelle | Pouces sur les exemples → classement de la bibliothèque et consigne à Nestor, en local | 2 j |
| 3 — Si le pilote le demande : code de reprise (b) | Service minimal derrière le relais (`auth_request`, `limit_req`, 64 Ko, pas de journal d'accès), chiffrement côté client 128 bits, enregistrement automatique, changer/effacer/oublier, purge à 12 mois, doc sécurité + fiche registre + avis DPO | 8-12 j + délai DPO |
| 4 — Plus tard, séparé : amélioration collective | Compteurs anonymes par exemple et métier, sans code, seuils, information/opt-in | 3-5 j + DPO |

L'étape 0 est à faire même si l'idée est abandonnée : elle corrige une fuite existante entre
comptes sur poste partagé et retire du texte de demande stocké sans usage.
