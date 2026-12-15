Feature: Notes
  The notes SPA route-mocked over the built app with its CSP enforced: a signed-out visitor is
  asked to sign in, and the owner writes, edits and deletes their notes.

  Scenario: A signed-out visitor is asked to sign in
    Given the visitor is signed out
    When the visitor opens the app
    Then the page asks them to sign in

  Scenario: The owner starts with no notes
    Given the owner is signed in with no notes
    When the visitor opens the app
    Then the page shows "No notes yet"

  Scenario: The owner writes a note and it is listed
    Given the owner is signed in with no notes
    When the visitor opens the app
    And the owner adds a note "Groceries"
    Then the notes list "Groceries"

  Scenario: The owner edits a note's body
    Given the owner is signed in with a note "Groceries"
    When the visitor opens the app
    And the owner opens the note "Groceries"
    And the owner writes "Milk, eggs" in its body and saves
    Then the note "Groceries" was saved with the body "Milk, eggs"

  Scenario: The owner deletes a note
    Given the owner is signed in with a note "Groceries"
    When the visitor opens the app
    And the owner opens the note "Groceries"
    And the owner deletes it
    Then the page shows "No notes yet"
