# Installation & Betrieb / Installation & Usage Guide

---

## Deutsch (für Büro-Anwender ohne EDV-Kenntnisse)

### Option 1: Windows-PC (empfohlen – keine Installation nötig)
1. Laden Sie aus den **GitHub Releases** die Datei `StuKoApp-Windows-x64.zip` herunter.
2. Entpacken Sie die ZIP-Datei in einen festen Ordner, z. B. `C:\StuKoApp`.
3. Klicken Sie doppelt auf **`StuKoApp-starten.bat`**.
4. Ihr Browser öffnet sich automatisch unter `http://localhost:8080`.
5. Beim ersten Start führt Sie der **Einrichtungs-Assistent** in unter einer Minute durch Firmenname, Bundesland und Admin-Passwort.
6. *(Optional)* Unter **Einstellungen → Server, Netzwerk & Datensicherung** können Sie **„Automatischer Start mit Serverstart“** aktivieren – dann startet StuKoApp nach jedem Windows-Neustart automatisch unsichtbar im Hintergrund (ohne Admin-Rechte).

**Nutzung von mehreren Büro-PCs im selben Netzwerk:**
- Lassen Sie StuKoApp einfach auf einem Büro-PC oder kleinen Server laufen.
- Öffnen Sie dort **Einstellungen → Server, Netzwerk & Datensicherung** – dort steht direkt die Netzwerk-Adresse (z. B. `http://192.168.1.42:8080`), die andere PCs im Browser als Lesezeichen speichern können.
- *(Hinweis: Beim ersten Start fragt die Windows-Firewall eventuell einmal nach – erlauben Sie den Zugriff für „Private Netzwerke“.)*

**Datensicherung (Backup) & Wiederherstellung:**
- Alle Daten liegen in **einer einzigen Datei**: `data\stukoapp.db`.
- Beim täglichen Start legt StuKoApp automatisch Sicherungen im Ordner `backups\` an (die letzten 14 Tage).
- Zusätzlich können Sie jederzeit unter **Einstellungen** per Klick ein aktuelles Backup herunterladen (z. B. auf einen USB-Stick).
- **Backup wieder einspielen (direkt im Browser):** Unter **Einstellungen → Server, Netzwerk & Datensicherung → Backup wiederherstellen** können Sie entweder eine heruntergeladene `.db`-Datei hochladen oder direkt eine automatische Tagessicherung aus der Liste wählen. StuKoApp prüft die Datei vorher auf Unversehrtheit und legt automatisch eine Sicherheitskopie des aktuellen Stands (`stukoapp-before-restore-...db`) an.
- **Notfall-Wiederherstellung von Hand (falls der Server nicht startet):** Server beenden, im Ordner `data\` die Dateien `stukoapp.db` (sowie ggf. `stukoapp.db-wal` und `stukoapp.db-shm`) löschen, gewünschte Backup-Datei nach `data\stukoapp.db` kopieren und Server neu starten.

### Option 2: Linux-PC / Notebook (empfohlen – ohne Node/npm-Installation!)
1. Laden Sie aus den **GitHub Releases** die Datei `StuKoApp-Linux-x64.tar.gz` herunter.
2. Entpacken Sie das Archiv in einen Ordner, z. B. `~/StuKoApp`:
   ```bash
   tar -xzf StuKoApp-Linux-x64.tar.gz -C ~
   ```
3. Starten Sie StuKoApp per Doppelklick oder im Terminal:
   ```bash
   ~/StuKoApp/StuKoApp-starten.sh
   ```
   *(Funktioniert auch auf Distributionen wie KDE Linux oder älteren Ubuntu-/Debian-Systemen ohne eigenes Node.js 22 / `npm`, da die Laufzeit direkt im Paket enthalten ist!)*
4. *(Optional)* Unter **Einstellungen → Server, Netzwerk & Datensicherung** den **Autostart** aktivieren – der `systemd`-Dienst nutzt automatisch die mitgelieferte Node-22-Laufzeit.

### Option 3: Linux-Server oder Büro-NAS (Docker)
```bash
git clone <repository-url> StuKoApp
cd StuKoApp
docker compose up -d
```
StuKoApp ist danach unter `http://<server-ip>:8080` erreichbar. Alle Daten liegen sicher in `./data` und `./backups`.

---

## English

### Option 1: Windows PC (Zero-Install Bundle)
1. Download `StuKoApp-Windows-x64.zip` from **GitHub Releases**.
2. Extract it to a permanent folder such as `C:\StuKoApp`.
3. Double-click **`StuKoApp-starten.bat`**.
4. Your browser opens automatically at `http://localhost:8080` with the 1-minute setup wizard.
5. *(Optional)* Under **Settings → Server, Network & Backup**, enable **"Start automatically with server/PC boot"** so StuKoApp starts silently in the background after every Windows restart.

**Multi-PC Office LAN Access:**
- Open **Settings → Server, Network & Backup** to see the LAN URL (e.g. `http://192.168.1.42:8080`) for colleagues on the same local network.

**Backups & Restore:**
- All data is stored in a single SQLite file (`data/stukoapp.db`).
- Automatic daily backups are created in `backups/` (last 14 days retained), and you can download a point-in-time snapshot anytime in **Settings**.
- **Restore in browser:** Under **Settings → Server, Network & Backup → Restore Backup**, upload any `.db` backup file or pick an automatic backup from the list. StuKoApp verifies database integrity first and automatically saves a safety copy (`stukoapp-before-restore-...db`) of the current state before replacing it.
- **Manual emergency restore:** Stop the server, remove `data/stukoapp.db` (plus any `-wal`/`-shm` sidecars), copy your backup file to `data/stukoapp.db`, and start the server again.

### Option 2: Linux PC / Laptop (Zero-Install Bundle – No Node/npm Required)
1. Download `StuKoApp-Linux-x64.tar.gz` from **GitHub Releases**.
2. Extract it, e.g. `tar -xzf StuKoApp-Linux-x64.tar.gz -C ~`.
3. Run `~/StuKoApp/StuKoApp-starten.sh` (bundles its own Node.js 22 runtime, so system Node/npm versions do not matter).
4. *(Optional)* Enable **Autostart** in Settings — the generated `systemd --user` service automatically uses the bundled Node 22 binary.

### Option 3: Linux Server / NAS (Docker Compose)
```bash
git clone <repository-url> StuKoApp
cd StuKoApp
docker compose up -d
```
