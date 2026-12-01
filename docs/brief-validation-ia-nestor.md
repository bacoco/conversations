# Brief de validation contradictoire — architecture produit de Nestor

Date : 10 octobre 2026<br />
Destinataire : IA ou expert produit indépendant<br />
Objet : valider, invalider ou améliorer le cadrage de Nestor sans reprendre ses conclusions par défaut

## 1. Mission de la revue

Vous devez examiner une proposition de refonte de Nestor, panneau droit d’Assist’IA.

Votre rôle n’est pas de reformuler les documents ni de chercher un compromis diplomatique. Vous devez :

- identifier les hypothèses fragiles ;
- signaler les contradictions ;
- comparer plusieurs architectures ;
- vérifier que la proposition sert réellement l’apprentissage ;
- proposer une meilleure solution si nécessaire ;
- distinguer ce qui est prouvé, inféré ou encore inconnu.

Ne produisez aucun code et ne modifiez aucun fichier. La revue attendue est une analyse produit, UX, pédagogique et, secondairement, de faisabilité.

## 2. Documents à lire

Lire dans cet ordre :

1. [Cadrage produit — Nestor, coach d’apprentissage](./cadrage-produit-nestor-coach-apprentissage.md)
2. [Étude UX des parcours réels](./etude-ux-parcours-nestor.md)
3. [Audit UX et revue de code](./audit-ux-panneau-nestor.md)
4. [Corrections du panneau](./corrections-panneau-nestor.md)
5. [Backlog historique](../BACKLOG-prompt-toolkit.md)

Le document 1 contient la proposition à challenger. Les documents 2 et 3 contiennent les preuves et les analyses antérieures. Le document 4 décrit les défauts techniques connus. Le document 5 permet de comprendre l’intention et l’historique des fonctionnalités.

La maquette antérieure à trois univers est mentionnée dans l’étude UX. Elle constitue une solution possible, pas une décision déjà prise.

## 3. Cadrage non négociable

Les éléments suivants proviennent de la demande produit et ne doivent pas être remplacés par une autre mission :

1. L’application a pour but principal d’apprendre progressivement à mieux utiliser l’IA.
2. Nestor est un coach, pas l’assistant métier principal.
3. L’Assistant central produit les réponses de fond.
4. Nestor ne doit pas faire systématiquement le travail d’apprentissage à la place de l’utilisateur.
5. Le public prioritaire peut n’avoir jamais utilisé de chatbot.
6. Les personnes connaissent surtout des logiciels traditionnels, des boutons et des formulaires.
7. Les cours, fiches, quiz, défis et la progression ont une raison d’être et ne doivent pas disparaître.
8. Les fonctions fréquemment demandées — résumé, rédaction, réécriture, organisation, transcription et modèles — doivent rester visibles ou être proposées de façon évidente.
9. Le produit existant doit évoluer ; il ne s’agit pas de repartir de zéro.
10. Le nombre actuel de boutons, modes et interlocuteurs est trop élevé.
11. Un panneau droit défilant est acceptable, mais un deuxième chatbot généraliste est problématique.
12. L’utilisateur doit pouvoir avancer sans être bloqué par le coach.

Vous pouvez contester la manière de satisfaire ces contraintes, pas les ignorer.

## 4. Proposition principale à évaluer

La proposition actuelle est un hybride :

- accueil stable avec trois grandes entrées ;
- zone contextuelle « Reprendre » ou « Maintenant » ;
- fonctions métier fréquentes visibles ;
- cœur du coaching sous forme de fil guidé et défilant ;
- cartes, boutons et champs ciblés plutôt qu’un champ libre permanent ;
- apprentissage structuré relié aux difficultés observées ;
- diminution progressive de l’aide ;
- production finale confiée à l’Assistant central ;
- conseil principal conservé dans le panneau droit ;
- mémoire pédagogique séparée du contenu sensible.

Les trois entrées proposées sont :

1. Préparer ou améliorer ma demande
2. Choisir une tâche courante
3. Apprendre et m’entraîner

Ces libellés et ce nombre ne sont pas considérés comme définitifs.

## 5. Alternatives à comparer

Évaluez au moins les quatre architectures suivantes.

### Option A — Hybride guidé recommandé

- accueil stable avec quelques boutons ;
- raccourcis de tâches ;
- parcours de coaching par étapes ;
- peu de saisie libre ;
- apprentissage intégré.

### Option B — Accueil à trois univers de la maquette antérieure

- Faire une tâche ;
- Améliorer mon échange ;
- Apprendre ;
- zone Reprendre ;
- sous-écrans spécialisés.

### Option C — Fonctions métier en premier

- accueil principalement composé de boutons « Résumer », « Rédiger », « Transcrire », etc. ;
- coaching inclus dans chaque parcours ;
- cours accessibles séparément.

### Option D — Coach conversationnel libre

- dialogue avec Nestor dans le panneau ;
- champ libre permanent ;
- Nestor choisit les fonctions à partir de la conversation.

Vous pouvez proposer une option E si aucune de ces architectures n’est satisfaisante.

## 6. Questions auxquelles répondre

### 6.1 Mission pédagogique

- La proposition apprend-elle réellement à formuler des demandes ?
- Risque-t-elle de simplement construire les demandes à la place de la personne ?
- À quel moment l’utilisateur doit-il essayer lui-même ?
- À quel moment montrer une version complète est-il utile ou contre-productif ?
- Comment vérifier qu’une compétence se transfère vers une autre tâche ?

### 6.2 Public sans culture du chatbot

- Les boutons et formulaires proposés sont-ils suffisants ?
- Le panneau défilant reste-t-il compréhensible sans ressembler à un chat ?
- Les concepts « demande », « réponse », « Assistant » et « Nestor » sont-ils distinguables ?
- Quels mots seraient encore trop abstraits ?
- L’accueil à trois entrées est-il déjà trop complexe ?

### 6.3 Risque du deuxième assistant

- La proposition évite-t-elle réellement un deuxième chatbot ?
- Un champ « Autre » ou une aide libre réintroduit-il ce problème ?
- Où placer l’aide produit sans créer un troisième interlocuteur ?
- Comment matérialiser visuellement que Nestor enseigne alors que le centre produit ?

### 6.4 Visibilité des fonctions demandées

- Les fonctions Résumer, Rédiger, Réécrire, Organiser, Transcrire et Modèles sont-elles assez visibles ?
- Faut-il les afficher toutes sur l’accueil ?
- Faut-il en recommander une selon le contexte ?
- Quel nombre de fonctions visibles reste compréhensible ?
- Une fonction métier peut-elle enseigner sans allonger excessivement le parcours ?

### 6.5 Architecture de l’accueil

- Trois entrées stables sont-elles le bon niveau ?
- « Préparer ou améliorer ma demande » est-il compréhensible ?
- « Choisir une tâche courante » ajoute-t-il un niveau inutile ?
- Faut-il ouvrir directement la liste des tâches fréquentes ?
- La zone « Reprendre » aide-t-elle ou surcharge-t-elle ?
- La stabilité spatiale doit-elle primer sur l’adaptation contextuelle ?

### 6.6 Accompagnement avant et après réponse

- Le parcours avant l’envoi pose-t-il trop de questions ?
- Les motifs proposés après une réponse couvrent-ils les besoins principaux ?
- L’analyse d’une réponse doit-elle être automatique, sur demande ou mixte ?
- Comment éviter de confondre « demande claire » et « réponse exacte » ?
- Faut-il permettre l’envoi direct d’une correction ou toujours passer par une relecture ?

### 6.7 Cours, quiz et progression

- Les cours structurés restent-ils assez visibles ?
- Quand proposer un exercice sans interrompre le travail ?
- Comment distinguer « cours consulté » et « compétence observée » ?
- Les quatre états de progression proposés sont-ils compréhensibles ?
- Comment faire diminuer l’aide sans que l’utilisateur ait l’impression de perdre une fonction ?

### 6.8 Automatisation

- L’absence d’appel automatique pendant la frappe est-elle trop restrictive ?
- Une intervention spontanée par séance est-elle utile ou arbitraire ?
- Que peut détecter l’interface localement sans envoyer de contenu au modèle ?
- Le conseil après chaque réponse doit-il être désactivé, discret ou actif par défaut ?
- Comment rendre toute automatisation visible et réversible ?

### 6.9 Vie privée et mémoire

- Quelles observations pédagogiques peut-on conserver sans stocker le contenu ?
- La reprise d’un travail exige-t-elle une conservation plus longue ?
- Comment expliquer simplement la mémoire pédagogique ?
- Quel comportement prévoir sur un poste partagé ?
- Que doit permettre l’écran de gestion de la mémoire ?

### 6.10 Faisabilité dans l’existant

- Quelles capacités actuelles peuvent être réutilisées ?
- Quelles interfaces actuelles doivent être supprimées plutôt que renommées ?
- Le fil guidé peut-il remplacer les six modes sans perdre une capacité importante ?
- Les raccourcis métier doivent-ils préparer un message ou produire directement un résultat ?
- Quel découpage permet d’obtenir un premier test sans lancer une refonte totale ?

## 7. Objections à examiner explicitement

Ne les écartez pas sans argument :

1. Trois boutons d’accueil peuvent encore être trois boutons de trop.
2. Une liste de six tâches peut recréer un tableau de bord chargé.
3. Un parcours guidé peut infantiliser des utilisateurs expérimentés.
4. Des choix fermés peuvent ne pas couvrir les situations métier.
5. Montrer une meilleure demande peut empêcher l’apprentissage actif.
6. Ne pas montrer une meilleure demande peut frustrer une personne pressée.
7. Lier tous les outils au coaching peut ralentir une tâche simple.
8. Séparer centre et panneau peut créer des allers-retours fatigants.
9. Une progression par compétences peut donner une impression de surveillance.
10. Une mémoire sans contenu peut manquer de preuves pour adapter l’aide.
11. Des fonctions très visibles peuvent détourner l’application de sa mission de coach.
12. Des fonctions trop discrètes peuvent rendre le produit inutile au premier contact.
13. Le fil défilant peut devenir un historique illisible après plusieurs étapes.
14. Le mot « demande » peut rester abstrait pour une personne très peu familière de l’IA.
15. Une mascotte et des cours peuvent paraître trop scolaires dans un contexte professionnel.

## 8. Format attendu de la réponse

Produisez une réponse structurée ainsi :

### 8.1 Verdict

Choisir une formulation claire :

- valider ;
- valider avec modifications majeures ;
- invalider et remplacer.

### 8.2 Ce qui est solidement étayé

Lister les éléments confirmés par les preuves disponibles.

### 8.3 Ce qui relève encore d’une hypothèse

Séparer les hypothèses produit, pédagogiques et techniques.

### 8.4 Faiblesses de la proposition

Donner les cinq faiblesses les plus graves, classées.

### 8.5 Architecture recommandée

Décrire :

- l’accueil ;
- le panneau pendant une tâche ;
- le parcours avant envoi ;
- le parcours après réponse ;
- la place des fonctions métier ;
- la place des cours ;
- la progression ;
- les réglages ;
- le comportement mobile.

### 8.6 Parcours complet illustré

Utiliser au minimum ces trois scénarios :

1. « Fais-moi un mail pour un client. »
2. « Résume ces notes de réunion. »
3. « La réponse est trop administrative. »

Montrer les écrans, boutons et destinations, pas seulement un principe abstrait.

### 8.7 Ce qu’il faut conserver, déplacer, fusionner ou supprimer

Fournir un tableau couvrant au minimum :

- Analyse ;
- Aide au prompting ;
- À la volée ;
- Bilan ;
- Coaching au fil de l’eau ;
- Questions suivantes ;
- chat Nestor ;
- cours ;
- fiches ;
- quiz ;
- défis ;
- bibliothèque ;
- Mes prompts ;
- transcription ;
- résumé ;
- relance de réponse ;
- progression ;
- récompenses.

### 8.8 Décisions à prendre maintenant

Limiter cette liste aux décisions qui bloquent réellement une maquette ou un test.

### 8.9 Décisions à reporter

Éviter de figer prématurément les détails qui peuvent attendre.

### 8.10 Prototype minimal à tester

Proposer le plus petit prototype permettant de trancher les hypothèses principales :

- nombre d’écrans ;
- scénarios ;
- profils ;
- mesures ;
- critères de réussite et d’échec.

## 9. Règles de qualité de la revue

- Ne pas approuver par politesse.
- Ne pas supposer que « conversationnel » signifie nécessairement « chatbot ».
- Ne pas supposer qu’un utilisateur novice veut moins de fonctions ; il peut surtout avoir besoin de fonctions mieux présentées.
- Ne pas proposer une architecture impossible à distinguer de l’Assistant central.
- Ne pas supprimer les cours sans proposer un mécanisme d’apprentissage équivalent.
- Ne pas conserver une fonction uniquement parce qu’elle existe déjà.
- Ne pas proposer plus de boutons sans expliquer le moment où ils apparaissent.
- Ne pas utiliser le mot « prompt » dans les libellés destinés au premier contact.
- Distinguer les résultats d’un test réel, l’inspection du code et les préférences de conception.
- Signaler les points nécessitant un test utilisateur plutôt que de les présenter comme certains.

## 10. Résultat recherché

À l’issue de la revue, l’équipe doit pouvoir répondre à quatre questions :

1. Quelle est la forme exacte du premier écran de Nestor ?
2. Comment Nestor accompagne-t-il une demande sans devenir un deuxième chatbot ?
3. Comment les fonctions métier restent-elles visibles sans transformer Nestor en boîte à outils ?
4. Comment cours, exercices et progression prouvent-ils que l’utilisateur apprend progressivement ?

Une réponse qui ne permet pas de trancher ces quatre points est insuffisante.
