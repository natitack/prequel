Feature: Notes on the running stack
  Nothing is mocked: the browser, the SPA host, the gateway, notes-worker and both databases are the
  ones the local stack runs, so a break between any two of them fails here.

  Scenario: The owner signs in by email and keeps a note
    Given the owner has asked for a sign-in link
    When the owner opens the link from the email
    And the owner adds a note of their own
    And the owner writes "Milk, eggs" in the note
    And the owner reloads the page
    Then the note still says "Milk, eggs"
    When the owner deletes the note
    And the owner reloads the page
    Then the note is gone

  Scenario: A signed-out visitor is refused the notes
    When a signed-out visitor asks for the notes
    Then the request is refused as unauthorized
