#!/bin/bash

# Step 1: Navigate to your home directory
cd /home/LMTest

# Step 2: Create the Project
bionic_tool create-project WhatsAppMarketing

# Step 3: Toggle On Coding
bionic_tool toggle-on-coding

# Step 4: Choose a Folder for Bionic to Work In
bionic_tool create-folder src

# Step 5: Verify the Project and Folder Configuration
bionic_tool list-dir /project

# Step 6: Optionally, Add Other Necessary Folders
# bionic_tool create-folder config

# Step 7: Start Using Bionic
# bionic_tool session-control create-project WhatsAppMarketing
# bionic_tool toggle-on-coding
# bionic_tool session-control create-folder src
# bionic_tool list-dir /project

echo "All steps completed."
