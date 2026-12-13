import assert from 'node:assert/strict';
import { checkDictatedCode, formatDictatedCode } from '../src/widget/wispr-formatter.js';

const java = formatDictatedCode(
  'public class demo open brace public static void main open brace system dot out dot println open paren open quote one plus two close quote close paren close brace close brace',
  'java'
);
assert.equal(java, 'public class Demo {\n    public static void main(String[] args) {\n        System.out.println("one plus two");\n    }\n}');
assert.equal(await checkDictatedCode(java, 'java'), true);
assert.equal(await checkDictatedCode('int x = ;', 'java'), false);
assert.equal(await checkDictatedCode('for (int i = 0; i < 4; i++) { System.out.println(i); }', 'java'), true);

const python = formatDictatedCode(
  'define function greet open paren close paren new line indent if true new line return open quote one plus two close quote new line dedent return none new line dedent print open paren greet open paren close paren close paren',
  'python'
);
assert.equal(python, 'def greet():\n    if True:\n        return "one plus two"\n    return None\nprint(greet())');
assert.equal(await checkDictatedCode(python, 'python'), true);
assert.equal(await checkDictatedCode('def greet():\nprint("bad indent")', 'python'), false);
console.log('PASS: Java and Python dictation formatting and offline syntax checks');
