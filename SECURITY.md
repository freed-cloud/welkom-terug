# Beveiliging

Welkom Terug draait op een tablet die door veel verschillende gasten wordt aangeraakt. Daarom zijn er maatregelen tegen meekijken, raden en misbruik.

## Maatregelen

| Risico | Maatregel |
| --- | --- |
| Pincode wordt buitgemaakt uit de opslag | Pincodes worden niet opgeslagen. Alleen een PBKDF2-SHA-256-hash met een willekeurige salt van 16 bytes per profiel en 150.000 rondes. |
| Pincode raden | Na 5 foute pogingen gaat het profiel 15 minuten op slot. Het beheerscherm ook. Zwakke pincodes zoals 1111 en 1234 worden geweigerd. |
| Pincode raden via een nieuw profiel | Per voornaam hooguit 5 nieuwe profielen per 15 minuten. Zonder die grens kon je via de melding "Kies een andere pincode" de lockout omzeilen. De voornaam wordt hiervoor hooguit een kwartier onthouden. |
| Uitzoeken welke namen bestaan | Inloggen geeft altijd dezelfde melding, of de naam nu bestaat, niet bestaat of op slot zit. Bij een onbekende naam rekent de app even lang. |
| Timing-aanvallen op de vergelijking | Hashes worden in constante tijd vergeleken. |
| Volgende gast ziet gegevens van de vorige | Na 90 seconden zonder aanraking terug naar het begin. Het beginscherm wist alle velden, ook een naam of melding die iemand daar 90 seconden laat staan. De velden voor gasten staan op `autocomplete="off"`, zodat de browser geen eerdere namen, wensen of opmerkingen voorstelt. Het beheerscherm sluit na 5 minuten. Dat geldt ook na slaapstand: de eerste tik opent dan het beginscherm. Een antwoord op een vraag die te lang openstond, telt niet. |
| Kwaadaardige invoer (XSS) | Invoer wordt altijd als tekst weergegeven (`textContent`), nooit als HTML. Velden hebben een maximale lengte en stuurtekens worden verwijderd. |
| Code van buitenaf | Strikte Content Security Policy: alleen eigen scripts en stijlen, `connect-src 'none'`, geen inline code. |
| Clickjacking | De app weigert te draaien in een frame van een andere site. |
| Gegevens kwijt door een storing | Is de opslag niet te lezen, dan overschrijft de app niets en vraagt om hulp. Is de opslag vol, dan krijgt de gast geen bevestiging van een bestelling die niet is bewaard. |
| Te veel gegevens bewaren | Alleen voornaam, wensen en de laatste 30 bestellingen. Automatisch verwijderen na de bewaartermijn, ook als de tablet weken aan blijft staan. Een gast houdt hooguit de termijn waar hij toestemming voor gaf. Afgehandelde bestellingen verdwijnen 24 uur na het bestellen. Alleen de laatst afgehandelde blijft staan tot het beheer dicht is, om een verkeerde tik terug te draaien. Wordt een profiel verwijderd of verloopt het, dan verdwijnen naam en wensen ook uit de bestellingen die nog openstaan. |

## Bekende beperkingen van deze demo

- **Opslag op het apparaat:** de gegevens staan in `localStorage` van de tablet, onversleuteld (de pincodes uitgezonderd). Wie fysiek toegang heeft tot de tablet en de ontwikkelhulpmiddelen van de browser, kan voornamen en bestellingen zien. In een productieversie horen de gegevens versleuteld op een server te staan en draait de tablet in kioskmodus.
- **Pincode van 4 cijfers:** er zijn maar 10.000 combinaties. De lockout maakt raden via het scherm onpraktisch, maar wie de opgeslagen hashes kopieert, kan ze offline proberen. Daarom bevat een profiel geen gevoelige gegevens. Een productieversie moet de hashes op een server bewaren.
- **Lockout per apparaat:** wie de opslag van de browser wist, wist ook de lockout. Ook dit lost een backend op.
- **Gegevens downloaden:** het bestand komt in de downloadmap van de tablet te staan. Het scherm vraagt de gast om het personeel het te laten wissen. Een productieversie stuurt het naar de gast zelf.
- **Zelfde voornaam en pincode:** kiest iemand een pincode die al bij die voornaam hoort, dan zegt de app dat hij een andere moet kiezen. Dat verraadt dat de combinatie bestaat. De grens van 5 per kwartier maakt gericht raden onpraktisch.
- **GitHub Pages** laat geen eigen HTTP-headers toe. De CSP staat daarom in een `<meta>`-tag.

## Een kwetsbaarheid melden

Meld beveiligingsproblemen via een [privé security-advies op GitHub](https://github.com/freed-cloud/welkom-terug/security/advisories/new), niet in een openbaar issue.
