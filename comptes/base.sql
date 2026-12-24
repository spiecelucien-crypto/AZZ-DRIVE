-- Base des comptes AZZ DRIVE (D1, juridiction « eu »). Les jours sont comptés depuis le 1er janvier 1970.
CREATE TABLE comptes (id TEXT PRIMARY KEY, pseudo TEXT NOT NULL, reglages TEXT NOT NULL DEFAULT '{}', secours TEXT NOT NULL, cree INTEGER NOT NULL, vu INTEGER NOT NULL);
CREATE TABLE cles (id TEXT PRIMARY KEY, compte TEXT NOT NULL REFERENCES comptes(id), site TEXT NOT NULL, spki TEXT NOT NULL, algo INTEGER NOT NULL, compteur INTEGER NOT NULL DEFAULT 0);
CREATE TABLE sessions (jeton TEXT PRIMARY KEY, compte TEXT NOT NULL REFERENCES comptes(id), vu INTEGER NOT NULL);
CREATE TABLE defis (id TEXT PRIMARY KEY, fin INTEGER NOT NULL);
CREATE INDEX cles_compte ON cles (compte);
CREATE INDEX sessions_compte ON sessions (compte);
CREATE INDEX comptes_vu ON comptes (vu);
