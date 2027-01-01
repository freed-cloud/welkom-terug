# Taken voor de verbeter-agent (Welkom Terug)

Bovenste open taak eerst. Afgevinkt = klaar en in een pull request.

## 1. Kapot of onjuist

- [x] Vaste wensen ("geen ui") kwamen niet op het keukenscherm.
- [x] Profielen werden alleen bij het opstarten opgeruimd. Een tablet die aan blijft staan bewaarde ze voor altijd.
- [x] Pincode raden kon onbeperkt via Ik ben nieuw, langs de lockout heen.
- [x] De melding bij te veel pogingen verraadde dat een naam bestaat, terwijl SECURITY.md zei van niet.
- [x] Twee gasten met dezelfde voornaam: de een zette de ander op slot door gewoon in te loggen.
- [x] Na verwijderen van een profiel bleef de naam in de bestellingen staan.
- [x] Snel dubbel tikken op Profiel aanmaken gaf twee profielen.
- [x] Hetzelfde nog een keer liet gerechten die er niet meer zijn stil weg.

## 2. Betrouwbaarheid

- [x] Beschadigde opslag: de app begon opnieuw bij instellen en overschreef alles, zonder melding. Nu een eigen scherm en er wordt niets overschreven. Losse beschadigde regels worden overgeslagen, met een melding in Beheer.
- [x] Opslag vol: de gast kreeg een melding, maar daarna toch Bedankt. Nu blijft de bestelling staan met uitleg.
- [x] Bewaartermijn korter zetten verwijderde meteen profielen, zonder te vragen hoeveel.
- [x] Bewaartermijn langer zetten gold ook voor gasten die voor een kortere termijn toestemming gaven.
- [x] Gerecht zonder prijs werd 0 euro.
- [x] Leeg veld of dubbel tikken bij de personeelspincode telde als foute poging.
- [x] Twee tabbladen (gast en keuken) overschreven elkaars bestellingen.
- [x] Op Terug tikken tijdens het controleren van een pincode: je kwam toch in het beheer of kreeg toch een profiel.
- [x] Menu wijzigen terwijl er in een ander tabblad een bestelling binnenkomt: prijs, naam, beschikbaarheid en verwijderen gingen stil verloren.
- [x] Verlopen profiel: naam en wensen bleven staan in een bestelling die nooit was afgehandeld.
- [x] Raakt een gerecht op terwijl de gast kiest, dan verdween het stil uit de bestelling. Nu staat erbij wat er weg is.
- [x] De opmerking van een afgebroken bestelling ging mee met de volgende bestelling van dezelfde gast.
- [x] Een bestelling die van gisteren is blijven staan, leek van vandaag. Nu staat de datum erbij.
- [x] De tests draaien op GitHub bij elke pull request.
- [x] Tablet uit slaapstand: de vorige gast (of het beheer) stond nog open, en een tik verlengde dat.
- [x] Een openstaande vraag ("Weet je zeker...") hield de automatische uitlog tegen. De volgende kon dan op OK tikken.
- [x] Een verkeerde tik op Afgehandeld was niet terug te draaien. Nu staat er Zet terug, voor de laatste bestelling.
- [x] Een naam (of foutmelding) op het beginscherm bleef voor altijd staan als iemand wegliep.
- [x] De velden voor vaste wensen en de opmerking stonden toe dat de browser eerdere invoer van andere gasten voorstelt.
- [x] De bestelling verdween na 90 seconden zonder waarschuwing. Nu staat er 15 seconden van tevoren "Ben je er nog?".
- [x] Profiel verwijderen terwijl de keuken nog bezig is: de wensen ("geen noten") verdwenen daar stil. Nu staat dat erbij, voor de gast en het personeel.
- [x] Verkeerde tik op Afgehandeld bij een bestelling van langer dan 24 uur geleden: die was meteen voorgoed weg, zonder Zet terug.
- [x] Wie in Beheer op Menu, Gasten of Instellingen staat, zag niet dat er een bestelling binnenkwam. Nu staat het aantal op het tabblad.
- [x] Welkom terug en Mijn gegevens liepen niet mee met het andere tabblad. Een favoriet die net op was, gaf na een tik een lege bestelling zonder uitleg.
- [x] Beheer op slot zei altijd "Wacht 15 minuten", ook als het er nog 1 was.
- [x] Dubbele spatie of ander aanhalingsteken in de naam: inloggen lukte dan niet.
- [ ] Twee gasten zonder profiel heten allebei "Gast" bij de keuken, en het scherm zegt "Neem gerust plaats". Het personeel weet dan niet wie wat kreeg. Freddy: een volgnummer tonen aan gast en keuken, of een tafelnummer vragen?
- [ ] Het beheerscherm sluit na 5 minuten zonder aanraking. Daarna ziet de keuken geen nieuwe bestellingen, zonder melding. Freddy: op het beginscherm "Personeel (2 nieuw)" tonen (zonder namen), of het keukenscherm open laten staan?
- [ ] De personeelspincode is niet te wijzigen zonder alles te wissen. Freddy: toevoegen?
- [ ] Profielen van voor deze versie weten niet voor welke termijn de gast toestemming gaf. Daarvoor geldt de ingestelde termijn.
- [ ] Een andere browser op dezelfde tablet, of een tweede apparaat, ziet de bestellingen niet. Dat kan pas met een backend.

## 3. Afwerking

- [x] Mijn gegevens zei "alles", maar toonde alleen het aantal bestellingen. Nu ook de bestellingen, de opmerkingen en wat er bij de keuken staat.
- [x] Lichte teksten waren slecht leesbaar, schermlezers lazen foutmeldingen niet voor, en de knoppen + en - noemden het gerecht niet.
- [ ] Nakijken op een echte tablet: slaapstand en snel tikken op + (mag niet inzoomen). Hier alleen nagebootst in Chromium.
- [x] Enter op het schermtoetsenbord deed niets bij instellen, profiel maken en het menu.
- [x] Wie net een profiel maakte en het menu annuleerde, las "Welkom terug".
- [ ] Nakijken op een echte iPad: de naamvelden vragen de tablet om namen niet te "verbeteren". Dat is hier niet te testen.
- [x] Telefoon: het menubeheer liep buiten beeld.
- [ ] Een gast kan vaste wensen niet zelf aanpassen, alleen het profiel verwijderen en opnieuw maken. Freddy: toevoegen? De AVG geeft gasten recht op correctie.
- [ ] Roadmap in de README (backend, kassakoppeling, talen, allergenen) zijn nieuwe functies: keuze van Freddy.
