CREATE TABLE study_identity(issuer TEXT NOT NULL, subject TEXT NOT NULL, owner TEXT NOT NULL UNIQUE, PRIMARY KEY(issuer,subject));
CREATE TABLE study_session(digest TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE study_login(state TEXT PRIMARY KEY,browser TEXT NOT NULL,nonce TEXT NOT NULL,verifier TEXT NOT NULL,target TEXT NOT NULL,owner TEXT,expires INTEGER NOT NULL);
